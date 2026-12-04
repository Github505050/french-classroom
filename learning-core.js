// Pure learning and progress helpers, shared by browser and tests.
(function(root){
 const DAY=86400000,intervals=[1,3,7,14,30];
 function mergeProgress(base,local,remote){
  const merged={},conflicts={};const keys=new Set([...Object.keys(base||{}),...Object.keys(local),...Object.keys(remote)]);
  for(const k of keys){const b=base?.[k],l=local[k],r=remote[k];let value;
   if(l===r)value=l;
   else if(base===null){if(l===undefined)value=r;else if(r===undefined)value=l;else{value=r;conflicts[k]={local:l,cloud:r}}}
   else if(l===b)value=r;else if(r===b)value=l;else{value=r;conflicts[k]={local:l??null,cloud:r??null}}
   if(typeof value==='string')merged[k]=value;
  }return {merged,conflicts}
 }
 function initialReview(now=Date.now()){return {stage:0,anchor:now,due:now+DAY}}
 function afterReview(previous,good,now=Date.now()){const stage=good?Math.min((previous?.stage??-1)+1,intervals.length):-1,anchor=good&&previous?.stage>=0?previous.anchor||now:now;return {stage,anchor,due:stage>=intervals.length?null:good?Math.max(now+DAY,anchor+intervals[stage]*DAY):now+DAY}}
 const api={mergeProgress,initialReview,afterReview,intervals};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.classroomLearning=api;
})(globalThis);
