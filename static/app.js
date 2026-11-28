(() => {
"use strict";
const $ = id => document.getElementById(id);
const PERIODS = { "1m":["1d","5d"],"5m":["1d","5d","1mo"],"15m":["5d","1mo"],"30m":["5d","1mo"],"1h":["5d","1mo","3mo"],"1d":["1mo","3mo","6mo","1y","2y","5y","10y"],"1wk":["3mo","6mo","1y","2y","5y","10y"],"1mo":["1y","2y","5y","10y"]};
const DEFAULTS = {"1m":"5d","5m":"1mo","15m":"1mo","30m":"1mo","1h":"3mo","1d":"1y","1wk":"5y","1mo":"10y"};
const periodLabels = {"1d":"1 day","5d":"5 days","1mo":"1 month","3mo":"3 months","6mo":"6 months","1y":"1 year","2y":"2 years","5y":"5 years","10y":"10 years"};
const intervalLabels = {"1m":"1-minute","5m":"5-minute","15m":"15-minute","30m":"30-minute","1h":"Hourly","1d":"Daily","1wk":"Weekly","1mo":"Monthly"};
let chart, candleSeries, markersPlugin, candles = [], trades = [], direction = "long", ticker = "AAPL", interval = "1d", period = "1y", loadingSequence = 0;
let overlayLines = [];
const money = n => "$" + Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const num = n => Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:4});
const percent = n => Number(n).toFixed(2)+"%";
const dateText = t => new Date(t * 1000).toLocaleString("en-US",{year:"2-digit",month:"short",day:"numeric",...(interval==="1d"||interval==="1wk"||interval==="1mo"?{}:{hour:"2-digit",minute:"2-digit"})});
const toast = s => {const e=$("toast");e.textContent=s;e.classList.add("show");clearTimeout(e._timer);e._timer=setTimeout(()=>e.classList.remove("show"),4500)};
const getNumber = (id,min,max) => {const n=Number($(id).value);if(!Number.isFinite(n)||n<min||n>max)throw Error(id+" must be between "+min+" and "+max);return n};
function setPeriods(){const i=$("interval").value, p=$("period");p.replaceChildren();PERIODS[i].forEach(v=>{const option=document.createElement("option");option.value=v;option.textContent=periodLabels[v];p.appendChild(option)});const custom=document.createElement("option");custom.value="custom";custom.textContent="Custom date range";p.appendChild(custom);p.value=DEFAULTS[i];$("customDates").hidden=true;}
function syncTarget(){const sl=Number($("stopPct").value),r=Number($("rr").value);if(sl>0&&r>0)$("targetPct").value=Number((sl*r).toFixed(4))}
function syncRatio(){const sl=Number($("stopPct").value),tp=Number($("targetPct").value);if(sl>0&&tp>0)$("rr").value=Number((tp/sl).toFixed(4))}
function makeChart(){
  chart=LightweightCharts.createChart($("chart"),{layout:{background:{type:"solid",color:"#121b29"},textColor:"#8195a9",fontFamily:"DM Sans"},grid:{vertLines:{color:"#1c2937"},horzLines:{color:"#1c2937"}},rightPriceScale:{borderColor:"#2b3747"},timeScale:{borderColor:"#2b3747",timeVisible:true,secondsVisible:false},crosshair:{mode:LightweightCharts.CrosshairMode.Normal,vertLine:{color:"#66839b",labelBackgroundColor:"#345161"},horzLine:{color:"#66839b",labelBackgroundColor:"#345161"}},handleScroll:true,handleScale:true,localization:{priceFormatter:x=>"$"+x.toFixed(2)}});
  candleSeries=chart.addSeries(LightweightCharts.CandlestickSeries,{upColor:"#3dddae",downColor:"#f36c7a",wickUpColor:"#3dddae",wickDownColor:"#f36c7a",borderVisible:false});
  chart.subscribeClick(param=>{if(!param.time||!candles.length)return;const idx=candles.findIndex(c=>c.time===param.time);if(idx>=0)addTrade(idx)});
  const ro=new ResizeObserver(()=>chart.applyOptions({width:$("chart").clientWidth,height:$("chart").clientHeight}));ro.observe($("chart"));chart.applyOptions({width:$("chart").clientWidth,height:$("chart").clientHeight});
}
function evaluate(t){
  // Entry is at selected candle CLOSE; the next candle is the first eligible exit candle.
  const entry=t.entry, stop=t.stop, target=t.target;
  for(let i=t.entryIndex+1;i<candles.length;i++){
    const c=candles[i], stopHit=t.side==="long"?c.low<=stop:c.high>=stop, targetHit=t.side==="long"?c.high>=target:c.low<=target;
    if(stopHit||targetHit){
      // Conservatively assume stop fills first when both target and stop occur on one candle.
      const isWin=targetHit&&!stopHit;
      t.exitIndex=i;t.exitTime=c.time;t.exitPrice=isWin?target:stop;t.status=isWin?"win":"loss";t.r=isWin?t.reward:-1;return t;
    }
  }
  t.status="open";t.exitIndex=null;t.exitTime=null;t.exitPrice=null;t.r=null;return t;
}
function addTrade(index){
  try{
    const stopPct=getNumber("stopPct",0.01,99),targetPct=getNumber("targetPct",0.01,999);
    const quantity=getNumber("quantity",1,1e9); if(!Number.isInteger(quantity))throw Error("Quantity must be a whole number of shares.");
    const c=candles[index],entry=c.close,sign=direction==="long"?1:-1;
    const stop=entry*(1-sign*stopPct/100),target=entry*(1+sign*targetPct/100);
    if(stop<=0||target<=0)throw Error("Stop and target must be positive. Reduce the percentage.");
    const trade={id:Date.now()+Math.random(),entryIndex:index,entryTime:c.time,entry,quantity,side:direction,stop,target,stopPct,targetPct,reward:targetPct/stopPct};
    trades.push(evaluate(trade));render();
    const outcome=trade.status==="win"?"Target reached":trade.status==="loss"?"Stop reached":"Still open at end of available history";
    toast(direction.toUpperCase()+" "+ticker+" at "+money(entry)+" · "+outcome);
  }catch(e){toast(e.message)}
}
function linesClear(){for(const x of overlayLines){try{candleSeries.removePriceLine(x)}catch(e){}}overlayLines=[]}
function renderMarkers(){
  linesClear();
  if(!candles.length)return;
  const markers=[];
  for(const t of trades){
    markers.push({time:t.entryTime,position:t.side==="long"?"belowBar":"aboveBar",color:t.status==="win"?"#3dddaf":t.status==="loss"?"#ff727c":"#a5b4c5",shape:t.side==="long"?"arrowUp":"arrowDown",text:"#"+(trades.indexOf(t)+1)+" "+(t.status==="win"?"WIN +"+t.r.toFixed(2)+"R":t.status==="loss"?"LOSS -1R":"OPEN")});
    if(t.exitTime)markers.push({time:t.exitTime,position:t.side==="long"?"aboveBar":"belowBar",color:t.status==="win"?"#3dddaf":"#ff727c",shape:"circle",text:"#"+(trades.indexOf(t)+1)+" "+(t.status==="win"?"TP":"SL")});
  }
  markers.sort((a,b)=>a.time-b.time);
  if(markersPlugin){try{markersPlugin.detach()}catch(e){}}
  markersPlugin=LightweightCharts.createSeriesMarkers(candleSeries,markers);
  const recent=trades.at(-1);
  if(recent){
    for(const [price,color,title] of [[recent.entry,"#89b4ff","ENTRY"],[recent.target,"#3dddaf","TARGET"],[recent.stop,"#ff727c","STOP"]]){
      overlayLines.push(candleSeries.createPriceLine({price,color,lineWidth:1,lineStyle:LightweightCharts.LineStyle.Dashed,axisLabelVisible:true,title}));
    }
  }
}
function updateStats(){
  const closed=trades.filter(t=>t.status!=="open"),wins=closed.filter(t=>t.status==="win"),losses=closed.filter(t=>t.status==="loss");
  $("total").textContent=trades.length;
  $("wins").textContent=wins.length+" wins";$("losses").textContent=losses.length+" losses";
  $("winrate").textContent=closed.length?percent(wins.length/closed.length*100):"—";
  $("averageR").textContent=closed.length?(closed.reduce((a,t)=>a+t.r,0)/closed.length).toFixed(2)+"R":"—";
  const pnl=closed.reduce((sum,t)=>sum+(t.exitPrice-t.entry)*(t.side==="long"?1:-1)*t.quantity,0);
  $("netReturn").textContent=closed.length?(pnl<0?"−":pnl>0?"+":"")+money(Math.abs(pnl)):"—";
  $("netReturn").style.color=!closed.length?"":pnl>=0?"var(--green)":"var(--red)";
  $("goalPill").textContent=trades.length+" trades placed";
}
function renderRows(){
  const tbody=$("tradeRows");tbody.replaceChildren();
  if(!trades.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=16;td.className="empty-state";td.textContent="No trades yet. Click any candle on the chart to start testing your strategy.";tr.append(td);tbody.append(tr);return}
  [...trades].reverse().forEach(t=>{
    const tr=document.createElement("tr");
    const cells=[trades.indexOf(t)+1,dateText(t.entryTime),t.side.toUpperCase(),money(t.entry),money(t.stop),money(t.target),t.exitTime?dateText(t.exitTime):"—",t.exitTime?Number(((t.exitTime-t.entryTime)/86400).toFixed(3)).toString():"—",t.exitPrice?money(t.exitPrice):"—",t.status==="win"?"WIN":t.status==="loss"?"LOSS":"OPEN",t.r===null?"—":(t.r>0?"+":"")+t.r.toFixed(2)+"R",t.quantity,money(Math.abs(t.entry-t.stop)*t.quantity),money(Math.abs(t.target-t.entry)*t.quantity),t.exitPrice===null?"—":(t.status==="win"?"+":"−")+money(Math.abs(t.exitPrice-t.entry)*t.quantity)];
    cells.forEach((v,i)=>{const td=document.createElement("td");td.textContent=v;if(i===2){const s=document.createElement("span");s.className="side-pill "+t.side;s.textContent=v;td.replaceChildren(s)}if(i===9){const s=document.createElement("span");s.className="result-pill "+t.status;s.textContent=v;td.replaceChildren(s)}if((i===10||i===14)&&t.r!==null)td.style.color=t.r>=0?"var(--green)":"var(--red)";tr.append(td)});
    const td=document.createElement("td"),b=document.createElement("button");b.className="row-delete";b.title="Delete trade";b.textContent="×";b.addEventListener("click",()=>{trades=trades.filter(x=>x.id!==t.id);render()});td.append(b);tr.append(td);tbody.append(tr);
  });
}
function render(){updateStats();renderRows();renderMarkers()}
async function load(){
  const sym=$("symbol").value.trim().toUpperCase();
  if(!/^[A-Z0-9.\-^=]{1,15}$/.test(sym)){toast("Enter a valid stock ticker.");return}
  const sequence=++loadingSequence, i=$("interval").value,p=$("period").value;
  const start=$("startDate").value,end=$("endDate").value; if(p==="custom"&&(!start||!end||start>end)){toast("Select valid start and end dates.");return;} const rangeQuery=p==="custom"?"&start="+encodeURIComponent(start)+"&end="+encodeURIComponent(end):"";
  $("chartOverlay").classList.remove("hidden");$("chartOverlay").textContent="Loading "+sym+" candles…";
  try{
    const response=await fetch("/api/candles?symbol="+encodeURIComponent(sym)+"&interval="+encodeURIComponent(i)+"&period="+encodeURIComponent(p)+rangeQuery);
    const data=await response.json();if(sequence!==loadingSequence)return;
    if(!response.ok)throw Error(data.detail||"Could not fetch market data");
    ticker=sym;interval=i;period=p;candles=data.candles;trades=[]; // trades are tied to candle indices, so reset on change.
    candleSeries.setData(candles);$("chartTitle").textContent=sym;$("chartSymbol").textContent=sym;$("tickerIcon").textContent=sym[0];$("chartTitle").append($("chartSymbol"));
    $("chartSubtitle").textContent=intervalLabels[i]+" candles · "+(p==="custom"?start+" to "+end:periodLabels[p]);
    const last=candles.at(-1),first=candles[0];
    $("lastPrice").textContent=money(last.close);
    const change=(last.close/first.close-1)*100;
    $("priceChange").textContent=(change>=0?"+":"")+percent(change)+" over range";
    $("priceChange").style.color=change>=0?"var(--green)":"var(--red)";
    $("dataInfo").textContent=candles.length.toLocaleString()+" historical candles · "+sym+" · "+intervalLabels[i];
    chart.timeScale().fitContent();render();$("chartOverlay").classList.add("hidden");
  }catch(e){if(sequence!==loadingSequence)return;$("chartOverlay").textContent=e.message;toast(e.message)}
}
function exportCsv(){
  if(!trades.length){toast("Place a trade before exporting.");return}
  const rows=[["ticker","interval","period","entry_time","side","entry_price","stop_price","target_price","stop_pct","target_pct","quantity","pnl_dollars","exit_time","days_held","exit_price","result","r_multiple"],...trades.map(t=>[ticker,interval,period,new Date(t.entryTime*1000).toISOString(),t.side,t.entry,t.stop,t.target,t.stopPct,t.targetPct,t.quantity,t.exitPrice===null?"":(t.exitPrice-t.entry)*(t.side==="long"?1:-1)*t.quantity,t.exitTime?new Date(t.exitTime*1000).toISOString():"",t.exitTime?(t.exitTime-t.entryTime)/86400:"",t.exitPrice??"",t.status,t.r??""])];
  const csv=rows.map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download="trade-lab-"+ticker+"-"+Date.now()+".csv";a.click();URL.revokeObjectURL(url);
}
document.addEventListener("DOMContentLoaded",()=>{
 setPeriods();try{makeChart()}catch(e){$("chartOverlay").textContent="Chart library could not load. Check your internet connection.";return}
 $("loadBtn").addEventListener("click",load);
 $("symbol").addEventListener("keydown",e=>{if(e.key==="Enter")load()});
 document.querySelectorAll("[data-ticker]").forEach(b=>b.addEventListener("click",()=>{$("symbol").value=b.dataset.ticker;load()}));
 $("interval").addEventListener("change",()=>{setPeriods();load()});$("period").addEventListener("change",()=>{const custom=$("period").value==="custom";$("customDates").hidden=!custom;if(!custom)load()});$("applyDates").addEventListener("click",load);const today=new Date();const localDate=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");$("endDate").value=localDate(today);$("endDate").max=localDate(today);$("startDate").max=localDate(today);today.setDate(today.getDate()-30);$("startDate").value=localDate(today);
 document.querySelectorAll("[data-direction]").forEach(b=>b.addEventListener("click",()=>{direction=b.dataset.direction;document.querySelectorAll("[data-direction]").forEach(x=>x.classList.toggle("active",x===b));$("modeText").textContent=direction.toUpperCase();$("modeText").style.color=direction==="long"?"var(--green)":"var(--red)"}));
 $("stopPct").addEventListener("input",syncTarget);$("rr").addEventListener("input",syncTarget);$("targetPct").addEventListener("input",syncRatio);
 
 $("undoBtn").addEventListener("click",()=>{if(trades.length){trades.pop();render()}});
 $("clearBtn").addEventListener("click",()=>{trades=[];render();toast("All trades cleared")});
 $("exportBtn").addEventListener("click",exportCsv);
 load();
});
})();
