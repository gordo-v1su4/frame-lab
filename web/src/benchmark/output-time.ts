// Project the paired audio/output timestamp to the time of observation.
// Audio callbacks are quantized independently of the display. Using just
// contextTime adds up to an extra audio block of jitter at each cut.
export function outputTime(stamp:AudioTimestamp | undefined, nowMs:number, current:number, latency:number){
  const {contextTime,performanceTime}=stamp??{};
  if(contextTime!==undefined && Number.isFinite(contextTime) && contextTime>0){
    if(performanceTime!==undefined && Number.isFinite(performanceTime) && performanceTime>0){
      const age=(nowMs-performanceTime)/1000;
      if(Math.abs(age)<=.1)return Math.min(current,Math.max(0,contextTime+age));
    }else return Math.min(current,contextTime);
  }
  // Either no hardware stamps or a stale one (e.g. after device change).
  return Math.max(0,current-(latency||0));
}
