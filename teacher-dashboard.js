/* Teacher Portal Pro — read-only Firestore reporting. No student data is stored outside the signed-in session. */
(function () {
  'use strict';
  var records = [], sourceRows = [], state = {tab:'overview', query:'', status:'all', sort:'name', selected:null};
  var note = 'Loading student records…', lastRefresh = null;
  var assessmentRows=[],assessmentTests=[],assessmentState='idle',assessmentEpoch=0,openHistory=new Map(),reportDrafts=new Map();
  var E = function(v){return String(v == null ? '' : v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]})};
  var pct = function(a,b){return b ? Math.round(a/b*100) : 0};
  var num = function(v){if(v === '' || v === null || v === undefined)return null;var n=Number(v);return Number.isFinite(n)&&n>=0?n:null};
  function fmtDate(value){
    if(!value)return 'Not available';
    var d=value.toDate ? value.toDate() : value.seconds ? new Date(value.seconds*1000) : new Date(value);
    return Number.isNaN(d.getTime()) ? 'Not available' : d.toLocaleDateString('en-CA',{year:'numeric',month:'short',day:'numeric'});
  }
  function daysAgo(value){
    if(!value)return Infinity;
    var d=value.toDate ? value.toDate() : value.seconds ? new Date(value.seconds*1000) : new Date(value);
    return Number.isNaN(d.getTime()) ? Infinity : Math.max(0,(Date.now()-d.getTime())/86400000);
  }
  function syllabus(){return typeof window.classroomGetSyllabus==='function' ? window.classroomGetSyllabus()||[] : []}
  function foundations(){return typeof window.classroomFoundationOutline==='function' ? window.classroomFoundationOutline()||[] : []}
  function scoreMax(day){return ['recall','drills','sentences','changes','exit'].reduce(function(n,k){return n+(day[k]||[]).length},0)}
  function compute(row){
    var p=row.profile||{}, values=row.entries||{}, weekRows=[], foundRows=[], totalCompleted=0, totalPossible=0, scoreSum=0, scoreMaximum=0, scored=0;
    var outline=foundations();
    for(var f=0;f<14;f++){
      var base='french_foundations_v1_'+f, done=values[base+'_complete']==='1';
      var questionTotal=outline[f] ? outline[f].questionCount : null;
      var answered=Object.keys(values).filter(function(k){return k.indexOf(base+'_q_')===0 && String(values[k]).trim()!==''}).length;
      var correct=0;
      if(outline[f] && outline[f].answerSets)outline[f].answerSets.forEach(function(accepted,j){
        var answer=String(values[base+'_q_'+j]||'').trim().toLowerCase().normalize('NFC').replace(/[’]/g,"'").replace(/[.!?]/g,'').replace(/\s+/g,' ');
        if(answer && accepted.some(function(valid){return String(valid).trim().toLowerCase().normalize('NFC').replace(/[’]/g,"'").replace(/[.!?]/g,'').replace(/\s+/g,' ')===answer}))correct++;
      });
      foundRows.push({day:f+1,title:outline[f] ? outline[f].title : 'Foundation day '+(f+1),done:done,answered:answered,correct:correct,total:questionTotal});
      if(done)totalCompleted++;
    }
    syllabus().forEach(function(w){
      var lessons=[];
      (w.days||[]).forEach(function(d,i){
        var prefix='frenchportal_v2_'+w.id+'_day'+(i+1)+'_', old='frenchportal_v1_'+w.id+'_day'+(i+1)+'_';
        var done=values[prefix+'completed']==='yes', maximum=scoreMax(d), score=num(values[prefix+(d.scoreRevision?'score_'+d.scoreRevision:'score')]); if(score===null&&d.previousPracticeScore){score=num(values[prefix+'score_'+d.previousPracticeScore.revision]);if(score!==null)maximum=d.previousPracticeScore.max;} if(score===null&&d._legacyPreviousPracticeScore){score=num(values[prefix+'score_'+d._legacyPreviousPracticeScore.revision]);if(score!==null)maximum=d._legacyPreviousPracticeScore.max;} if(score===null&&d._olderPracticeScore){score=num(values[prefix+'score_'+d._olderPracticeScore.revision]);if(score!==null)maximum=d._olderPracticeScore.max;} if(score===null&&d._oldestPracticeScore){score=num(values[prefix+'score_'+d._oldestPracticeScore.revision]);if(score!==null)maximum=d._oldestPracticeScore.max;} if(score===null&&d.previousExpandedWrittenMax){score=num(values[prefix+'score_expanded']);if(score!==null)maximum=d.previousExpandedWrittenMax;} if(d.scoreRevision&&score===null&&d.previousWrittenMax){score=num(values[prefix+'score']);if(score!==null)maximum=d.previousWrittenMax;}
        if(d.lessonType==='assessment'||score!==null&&(maximum<=0||score>maximum))score=null;
        var redesigned=!!(d.lessonType&&Array.isArray(d.requiredPath)); if(redesigned)old+='redesign_'; var answers=0, oral=0, fields=[];
        ['recall','drills','sentences','changes','exit'].forEach(function(kind){
          (d[kind]||[]).forEach(function(q,j){
            var newRev=d.exerciseV2?.expandedPractice?.newAnswerRevision,revKind=newRev&&j>=6&&['drills','sentences'].includes(kind)?kind+'_'+newRev:kind==='drills'&&d.drillsRevision?kind+'_'+d.drillsRevision:kind==='changes'&&d.changesRevision?kind+'_'+d.changesRevision:kind==='sentences'&&d.sentencesRevision?kind+'_'+d.sentencesRevision:kind; var answer=values[old+revKind+'_'+j];
            if(typeof answer==='string' && answer.trim()){
              answers++;
              var prompt=Array.isArray(q)?q[0]:q.prompt;
              var label=kind+' '+(j+1),expanded=d.exerciseV2?.expandedPractice;if(expanded){var order=expanded.displayOrder;if(kind==='drills')label='A'+(order.A.indexOf(j)+1);else if(kind==='sentences')label=order.B.includes(j)?'B'+(order.B.indexOf(j)+1):'C'+(order.C.indexOf(j)+1);else if(kind==='changes')label='D'+(j+1);}
              fields.push({label:label,prompt:prompt||'',answer:answer});
            }
          });
        });
        var archived32=d.exerciseV2?.archivedPractice32;
        if(archived32){['drills','sentences','changes'].forEach(function(kind){(archived32[kind]||[]).forEach(function(q,j){var rev=archived32.newAnswerRevision&&j>=6&&kind!=='changes'?archived32.newAnswerRevision:archived32.answerRevision,v=values[old+kind+'_'+rev+'_'+j],order=archived32.displayOrder,label=kind==='drills'?'A'+(order.A.indexOf(j)+1):kind==='changes'?'D'+(j+1):order.B.includes(j)?'B'+(order.B.indexOf(j)+1):'C'+(order.C.indexOf(j)+1);if(typeof v==='string'&&v.trim())fields.push({label:'Archived 32-question '+label,prompt:q.prompt,answer:v});});});}
        var archived47=d.exerciseV2?.archivedPractice47;
        if(archived47){['drills','sentences'].forEach(function(kind){(archived47[kind]||[]).forEach(function(q,i){var j=i+6,v=values[old+kind+'_'+archived47.answerRevision+'_'+j],key=kind==='drills'?'A':'B';if(typeof v==='string'&&v.trim())fields.push({label:'Archived 47-question '+key+(archived47.displayOrder[key].indexOf(j)+1),prompt:q.prompt,answer:v});});});}
        (d.archivedChanges||[]).forEach(function(q,j){var a=values[old+'changes_'+j];if(typeof a==='string'&&a.trim())fields.push({label:'Archived D'+(j+1),prompt:Array.isArray(q)?q[0]:q.prompt,answer:a});});
        (d.archivedSentences||[]).forEach(function(q,j){var v=values[old+'sentences_'+j];if(typeof v==='string'&&v.trim())fields.push({label:'Archived C'+(j+1),prompt:q.prompt,answer:v});}); (d.archivedOral||[]).forEach(function(q,j){if(values[old+'oral_'+j]==='1')fields.push({label:'Archived speaking E'+(j+1),prompt:q[0],answer:'Practised (previous version)'});}); (d.oral||[]).forEach(function(_,j){if(values[old+'oral'+(d.oralRevision?'_'+d.oralRevision:'')+'_'+j]==='1')oral++});
        if(redesigned){(d.archivedListening?.questions||[]).forEach(function(q,j){var v=values[old+'listening_'+j];if(typeof v==='string'&&v.trim())fields.push({label:'Archived listening '+(j+1),prompt:q.prompt,answer:v})});(d.listening?.questions||[]).forEach(function(q,j){var v=values[old+'listening'+(d.listeningRevision?'_'+d.listeningRevision:'')+'_'+j];if(typeof v==='string'&&v.trim())fields.push({label:'Listening '+(j+1),prompt:q.prompt,answer:v})});['retell','roleplay','storytranslation','coacherror','coachwriting','coachmetrics'].forEach(function(k){var v=values[old+k+'_0'];if(typeof v==='string'&&v.trim())fields.push({label:k,prompt:'Optional notes',answer:v})})}
        lessons.push({day:Number.isInteger(d.day)?d.day:i+1,title:d.title||'Lesson '+(i+1),ready:d.status==='ready',done:done,completedAt:typeof values[prefix+'completedAt']==='string'?values[prefix+'completedAt']:'',
          score:score,max:maximum,answers:answers,oral:oral,fields:fields,storyNotes:typeof values['frenchportal_v2_story_'+w.id+'_day'+(i+1)+'_writing']==='string'?values['frenchportal_v2_story_'+w.id+'_day'+(i+1)+'_writing']:''});
        if(d.status==='ready')totalPossible++;
        if(done)totalCompleted++;
        if(score!==null && maximum>0){scored++;scoreSum+=score;scoreMaximum+=maximum}
      });
      weekRows.push({id:w.id,title:w.title||w.id,lessons:lessons});
    });
    return Object.assign({},row,{name:String(p.name||row.name||row.email||'Unnamed student'),email:String(p.email||row.email||''),
      dob:p.dob||'', lastSeen:p.lastSeen||null,updatedAt:row.updatedAt||null,
      weekly:weekRows, foundation:foundRows, completed:totalCompleted,foundationDone:foundRows.filter(function(x){return x.done}).length,
      weeklyDone:totalCompleted-foundRows.filter(function(x){return x.done}).length,
      possible:totalPossible+14,weeklyPossible:totalPossible,scored:scored,average:scoreMaximum ? pct(scoreSum,scoreMaximum) : null, scoreSum:scoreSum,scoreMaximum:scoreMaximum
    });
  }
  function setData(rows){
    if(!window.classroomIsTeacher)return;
    sourceRows=Array.isArray(rows)?rows:[];
    records=sourceRows.map(compute);
    lastRefresh=new Date();assessmentState='idle';assessmentEpoch++;note=records.length?'Student progress is synced from Firestore.':'No student records yet.';
    refresh();
  }
  function setStatus(message){if(!window.classroomIsTeacher)return;note=message;refresh()}
  function recompute(){records=sourceRows.map(compute);refresh()}
  function clear(){assessmentEpoch++;assessmentRows=[];assessmentTests=[];assessmentState='idle';openHistory.clear();reportDrafts.clear();records=[];sourceRows=[];state={tab:'overview',query:'',status:'all',sort:'name',selected:null};note='Loading student records…';lastRefresh=null}
  function refresh(){if(window.classroomIsTeacher && document.querySelector('#teacher-portal'))window.classroomRefresh?.()}
  function total(k){return records.reduce(function(n,r){return n+r[k]},0)}
  function icon(name){return '<span class="tp-symbol" aria-hidden="true">'+svgIcon(name)+'</span>'}

  var icons={users:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5"/>',activity:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',check:'<path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="10"/>',chart:'<path d="M3 3v18h18M8 16v-4m5 4V7m5 9V4"/>',home:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',tests:'<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 3h6v4H9zM9 12h6m-6 4h6"/>',notice:'<path d="m3 10 17-6v16L3 14zM7 15l2 6h3l-2-5"/>',book:'<path d="M12 5Q7 2 2 5v15q5-3 10 0 5-3 10 0V5q-5-3-10 0zm0 0v15"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',link:'<path d="M10 13l4-4M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 12a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-1 1"/>',chevron:'<path d="m9 6 6 6-6 6"/>'};
  function svgIcon(name){return '<svg class="tp-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.book)+'</svg>'}
  function readChecks(r){return Object.entries(r.entries||{}).filter(x=>/^frenchportal_v2_learning_/.test(x[0])).map(x=>{try{return {key:x[0],record:JSON.parse(x[1])}}catch{return null}}).filter(x=>x&&x.record?.checkedAt)}
  function submissionTime(value){const n=typeof value==='string'?Date.parse(value):typeof value==='number'?value:Number(value?.seconds||0)*1000;return Number.isFinite(n)?n:0}
  function uniqueAssessments(rows){const map=new Map();for(const row of rows||[]){const key=row.ownerUid+'|'+row.testId,old=map.get(key);if(!old||submissionTime(row.submittedAt)>=submissionTime(old.submittedAt))map.set(key,row)}return [...map.values()]}
  function verifiedAssessments(r){
    return uniqueAssessments(assessmentRows).filter(x=>x.ownerUid===r.uid&&x.result?.status==='published').map(x=>({row:x,test:assessmentTests.find(t=>t.id===x.testId)})).filter(x=>x.test&&Number.isFinite(x.row.result.total)&&x.row.result.total>=0&&x.row.result.total<=x.test.maxMarks).sort((a,b)=>String(a.row.result.publishedAt||'').localeCompare(String(b.row.result.publishedAt||'')));
  }
  function updateAssessmentDisplay(){if(state.tab==='overview'||(state.tab==='student'&&!document.querySelector('.tp-analytics-detail[open]')))refresh()}
  function refreshAssessments(){
    if(!window.classroomIsTeacher||assessmentState!=='idle'||!window.classroomTestUploads?.teacherList)return;
    assessmentState='loading';const epoch=++assessmentEpoch;
    Promise.all([window.classroomTestUploads.teacherList(),fetch('./tests.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Assessment catalogue unavailable');return r.json()})]).then(([rows,source])=>{
      if(epoch!==assessmentEpoch||!window.classroomIsTeacher)return;
      assessmentRows=Array.isArray(rows)?rows:[];assessmentTests=source.tests||[];assessmentState='ready';updateAssessmentDisplay()
    }).catch(()=>{if(epoch!==assessmentEpoch||!window.classroomIsTeacher)return;assessmentState='error';updateAssessmentDisplay()})
  }
  window.addEventListener?.('classroom-test-uploads-ready',refreshAssessments);
  window.addEventListener?.('classroom-assessment-changed',()=>{assessmentEpoch++;assessmentState='idle';assessmentRows=[];assessmentTests=[];});
  function countPending(){return uniqueAssessments(assessmentRows).filter(s=>!s.result||s.result.status==='unmarked').length}
  function progressMetric(label,done,max){return '<div class="tp-progress-metric"><div><strong>'+E(label)+'</strong><span>'+done+' / '+max+' · '+pct(done,max)+'%</span></div>'+progressBar(done,max)+'</div>'}
  function metricTone(name){return {users:'blue',activity:'purple',check:'green',chart:'amber',book:'purple',tests:'blue'}[name]||'green'}
  function tabbar(){return '<div class="tp-tabbar" role="group" aria-label="Teacher workspace sections">'+[['overview','Overview','home','blue'],['students','Students','users','purple'],['results','Results','chart','green'],['tests','Tests & Submissions','tests','amber'],['announcements','Announcements','notice','teal']].map(([id,label,ico,tone])=>{const active=(state.tab==='student'?'students':state.tab)===id;return '<button type="button" data-tp-tab="'+id+'" data-tp-tone="'+tone+'" class="'+(active?'selected':'')+'" aria-pressed="'+active+'">'+svgIcon(ico)+'<span>'+label+'</span></button>'}).join('')+'</div>'}
  function scoreChart(points,title,detail){
    if(!points.length)return '<div class="tp-chart"><h4>'+E(title)+'</h4><p>'+E(detail)+'</p><p>No available scores to chart.</p></div>';
    const w=480,h=132,coords=points.map((p,i)=>({x:points.length===1?240:26+i*428/(points.length-1),y:110-p.value*.9,p}));
    return '<div class="tp-chart"><h4>'+E(title)+'</h4><p>'+E(detail)+'</p><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+E(title+': '+points.map(p=>(p.name||p.label)+' '+p.value+'%').join(', '))+'"><g stroke="currentColor" opacity=".14">'+[20,65,110].map(y=>'<path d="M26 '+y+'H454"/>').join('')+'</g><path class="tp-chart-line" d="'+coords.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ')+'" stroke="#248d77" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'+coords.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="4" fill="#248d77"><title>'+E((p.p.name||p.p.label)+': '+p.p.value+'%')+'</title></circle>').join('')+'</svg><div class="tp-chart-values">'+points.map(p=>'<span title="'+E(p.name||p.label)+'">'+E(p.label)+' <strong>'+p.value+'%</strong></span>').join('')+'</div></div>'
  }
  function skillRows(items){
    const groups=[['Vocabulary / recall',['vocabulary','recall']],['Grammar / verbs',['conjugation','foundation','correction','repair','verbs','negation','grammar']],['Sentence construction',['sentence_building','thinking','sentences']],['Reading',['reading']],['Listening',['listening']],['Writing',['writing']],['Speaking',['speaking']]];
    return groups.map(([label,ids])=>{let earned=0,max=0,count=0;items.forEach(({row,test})=>test.sections.forEach(s=>{const score=row.result.sectionScores?.[s.id];if(ids.includes(s.id)&&typeof score==='number'&&Number.isFinite(score)&&score>=0&&score<=s.maxMarks){earned+=score;max+=s.maxMarks;count++}}));return {label,earned,max,count}})}
  function analytics(r){
    const checks=readChecks(r),verified=verifiedAssessments(r),weekly=r.weekly.map((w,i)=>{let n=0,m=0;w.lessons.forEach(d=>{if(d.score!==null&&d.max>0){n+=d.score;m+=d.max}});return {label:'W'+(i+1),value:m?pct(n,m):null}}).filter(x=>x.value!==null);
    const assessed=verified.map(({row,test},i)=>({label:'Test '+(i+1),name:test.title,value:pct(row.result.total,test.maxMarks)}));
    const skills=skillRows(verified);
    const checkGroups=[['Recall','recall'],['Verb / grammar','drills'],['Sentence building','sentences'],['Transformations','changes']].map(([label,k])=>{const rows=checks.filter(x=>x.key.includes('_'+k+'_'));return {label,rows,matched:rows.filter(x=>x.record.outcome==='match').length}});
    const review=checks.filter(x=>x.record.outcome==='review'),weak=checkGroups.filter(x=>x.rows.length).sort((a,b)=>a.matched/a.rows.length-b.matched/b.rows.length)[0];
    const priorities=review.length&&weak?'Revisit '+weak.label.toLowerCase()+' with the student and confirm alternative valid answers.':!verified.length?'Schedule an observed speaking and listening assessment.':'Review the latest published assessment and agree on one next target.';
    return '<section class="tp-card tp-analytics"><div class="tp-section-head"><div><h3>Learning performance</h3><p>Evidence-based progress, separate from lesson completion.</p></div></div><div class="tp-priority-note"><strong>Suggested next teaching focus</strong><p>'+E(priorities)+'</p></div><div class="tp-chart-grid">'+scoreChart(weekly,'Weekly written scores','Self-reported · weighted by available marks.')+scoreChart(assessed,'Published assessments',assessmentState==='ready'?'Teacher-published · tests may differ in difficulty.'+(assessmentRows.length>=200?' Latest 200 submissions only; older results may be missing.':''):assessmentState==='error'?'Assessment data unavailable — refresh records to retry.':'Assessment records not yet loaded.')+'</div><details class="tp-analytics-detail"><summary>Skill evidence & answer-review history</summary><p class="tp-faint">Skills use published section marks only; no inferred CEFR level. Written oral exercises do not count as speaking.</p>'+skills.map(s=>'<div class="tp-skill"><span>'+E(s.label)+'</span><strong>'+(s.max?s.earned+' / '+s.max:'Not assessed')+'</strong>'+(s.max?progressBar(s.earned,s.max):'')+'</div>').join('')+'<h4>Automatic answer checks</h4><p class="tp-faint">Exact matches are not teacher-certified grades. Alternative French answers may be valid.</p>'+checkGroups.map(s=>'<div class="tp-skill"><span>'+E(s.label)+'</span><strong>'+(s.rows.length?s.matched+' / '+s.rows.length+' matched':'Not checked')+'</strong></div>').join('')+(review.length?'<details class="tp-analytics-detail"><summary>'+review.length+' answers to review</summary>'+review.map(x=>{const m=x.key.match(/_([^_]+)_day(\d+)_(recall|drills|sentences|changes)_(\d+)$/),w=m&&syllabus().find(w=>w.id===m[1]),d=w?.days[Number(m?.[2])-1],q=d?.[m?.[3]]?.[Number(m?.[4])];return '<div class="tp-response"><small>'+E(d?'Day '+(d.day||m[2]):'Earlier lesson')+'</small><strong>'+E(Array.isArray(q)?q[0]:q?.prompt||'Saved answer check')+'</strong><p>'+E(x.record.previous||'No earlier answer saved')+'</p></div>'}).join('')+'</details>':'')+'</details><details class="tp-analytics-detail"><summary>Teacher feedback & individual progress report</summary><p class="tp-faint">Published assessment feedback is visible below. New notes and targets here are for the downloadable report only; they are not sent or saved to the student account.</p>'+verified.slice(-3).reverse().map(({row,test})=>'<div class="tp-response"><strong>'+E(test.title)+'</strong><p>'+E(row.result.feedback||'No written feedback')+'</p></div>').join('')+'<button type="button" class="tp-link" data-tp-tab="tests">Open assessment feedback and marking →</button><label class="tp-report-label">Teacher feedback<textarea id="tp-report-feedback" rows="3" maxlength="3000" placeholder="Strengths and specific corrections">'+E(reportDrafts.get(r.uid)?.feedback||'')+'</textarea></label><label class="tp-report-label">Next learning target<textarea id="tp-report-target" rows="2" maxlength="1000" placeholder="One measurable learning target">'+E(reportDrafts.get(r.uid)?.target||'')+'</textarea></label><button type="button" class="tp-report-button" id="tp-export-student">'+svgIcon('download')+' Download individual progress report</button><button type="button" class="tp-link" id="tp-print-student">Printable report (HTML)</button></details></section>'
  }
  function historySection(r,id,label,done,max,content,defaultOpen){
    const key=r.uid+'|'+id,open=openHistory.has(key)?openHistory.get(key):defaultOpen;
    return '<details class="tp-card tp-history" data-tp-history="'+E(id)+'" '+(open?'open':'')+'><summary><span class="tp-history-icon">'+svgIcon(done===max&&max?'check':'book')+'</span><span class="tp-history-copy"><strong>'+E(label)+'</strong><small>'+done+' / '+max+' lessons completed</small>'+progressBar(done,max)+'</span><span class="tp-history-chevron">'+svgIcon('chevron')+'</span></summary><div class="tp-lesson-grid">'+content+'</div></details>'
  }
  function exportStudent(printable=false){
    const r=records.find(x=>x.uid===state.selected);if(!window.classroomIsTeacher||!r)return;
    const notes=reportDrafts.get(r.uid)||{},tests=verifiedAssessments(r),lines=['French Classroom — Individual progress report','Student: '+r.name,'Report date: '+new Date().toLocaleDateString(),'Foundation: '+r.foundationDone+'/14','Weekly lessons: '+r.weeklyDone+'/'+r.weeklyPossible,'Self-reported weighted written average: '+(r.average===null?'Not recorded':r.average+'%'),'Last sign-in: '+fmtDate(r.lastSeen),'Last progress sync: '+fmtDate(r.updatedAt),'','Published assessments: '+(assessmentState==='ready'?(assessmentRows.length>=200?'Latest 200 submissions only':''):'Not fully available')];
    tests.forEach(({row,test})=>lines.push(test.title+': '+row.result.total+'/'+test.maxMarks,'Feedback: '+(row.result.feedback||'—')));
    lines.push('','Skill evidence (published section marks):',...skillRows(tests).map(s=>s.label+': '+(s.max?s.earned+'/'+s.max:'Not assessed')),'','Teacher feedback: '+(notes.feedback||'Not provided'),'Next target: '+(notes.target||'Not provided'),'','Completion and scores do not certify a CEFR level.');
    const report=printable?'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Individual progress report</title><style>body{font:15px/1.65 system-ui,sans-serif;color:#203b50;max-width:760px;margin:35px auto;padding:24px}h1{font-size:25px;border-bottom:3px solid #176d55;padding-bottom:12px}p{white-space:pre-wrap;overflow-wrap:anywhere}footer{font-size:12px;color:#526d7d}@media print{body{margin:0;padding:0}}</style><h1>Mon Espace Français</h1><p>'+E(lines.join('\n'))+'</p><footer>Confidential student report · Use your browser Print command to save as PDF.</footer></html>':lines.join('\n');const url=URL.createObjectURL(new Blob([report],{type:printable?'text/html;charset=utf-8':'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='french-classroom-progress-report.'+(printable?'html':'txt');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }

  function metrics(){
    var active=records.filter(function(r){return daysAgo(r.lastSeen)<=7}).length;
    var totalScores=records.reduce(function(n,r){return n+r.scored},0);
    var weightedMax=total('scoreMaximum');
    return '<div class="tp-metrics" aria-label="Classroom statistics">'+
      metric('Students',records.length,'Registered profiles','users')+
      metric('Signed in this week',active,'Last sign-in within 7 days','activity')+
      metric('Lessons completed',total('completed'),'Foundation + weekly','check')+
      metric('Scores recorded',totalScores,weightedMax?pct(total('scoreSum'),weightedMax)+'% self-reported average':'No marks yet','chart')+'</div>';
  }
  function metric(label,value,detail,symbol){return '<article class="tp-stat" data-tp-tone="'+metricTone(symbol)+'"><div class="tp-stat-top">'+E(label)+icon(symbol)+'</div><strong>'+E(value)+'</strong><small>'+E(detail)+'</small></article>'}
  function avatar(s){var initials=s.name.trim().split(/\s+/).slice(0,2).map(function(w){return w.charAt(0).toUpperCase()}).join('')||'S';return '<span class="tp-avatar" aria-hidden="true">'+E(initials)+'</span>'}
  function progressBar(a,b){return '<span class="tp-track"><span style="width:'+pct(a,b)+'%"></span></span>'}
  function grade(r){return r.average===null?'<span class="tp-faint">Not recorded</span>':'<strong>'+r.average+'%</strong><small class="tp-faint">Self-entered</small>'}
  function studentStatus(r){return daysAgo(r.lastSeen)<=7?'<span class="tp-chip active">Signed in recently</span>':r.completed?'<span class="tp-chip">In progress</span>':'<span class="tp-chip muted">Not started</span>'}
  function filtered(){
    var q=state.query.toLowerCase().trim(), rows=records.filter(function(r){
      if(q && (r.name+' '+r.email).toLowerCase().indexOf(q)===-1)return false;
      if(state.status==='active' && daysAgo(r.lastSeen)>7)return false;
      if(state.status==='progress' && !r.completed)return false;
      if(state.status==='unstarted' && r.completed)return false;
      if(state.status==='scored' && !r.scored)return false;
      return true;
    });
    rows.sort(function(a,b){
      if(state.sort==='completed')return b.completed-a.completed||a.name.localeCompare(b.name);
      if(state.sort==='score')return (b.average===null?-1:b.average)-(a.average===null?-1:a.average)||a.name.localeCompare(b.name);
      if(state.sort==='recent')return daysAgo(a.lastSeen)-daysAgo(b.lastSeen);
      return a.name.localeCompare(b.name);
    });
    return rows;
  }
  function toolbar(){
    return '<div class="tp-toolbar"><label class="tp-search-label">Search students<input id="tp-search" type="search" placeholder="Search by name or email" autocomplete="off" value="'+E(state.query)+'"></label>'+
      '<label>Show<select id="tp-status"><option value="all">All students</option><option value="active">Signed in (7 days)</option><option value="progress">With completions</option><option value="unstarted">Not started</option><option value="scored">With scores</option></select></label>'+
      '<label>Sort by<select id="tp-sort"><option value="name">Name (A–Z)</option><option value="completed">Lessons completed</option><option value="score">Average score</option><option value="recent">Recent sign-in</option></select></label></div>';
  }
  function summaryTable(rows){
    if(!rows.length)return '<div class="tp-empty"><strong>No matching students</strong><p>Try another search or filter. If this is a new class, share the registration link.</p></div>';
    return '<div class="tp-table-wrap"><table class="tp-table tp-directory-table"><thead><tr><th scope="col">Student</th><th scope="col">Sign-in status</th><th scope="col">Lessons</th><th scope="col">Weekly progress</th><th scope="col">Scores</th><th scope="col"></th></tr></thead><tbody>'+
      rows.map(function(r){return '<tr><td data-label="Student"><div class="tp-person">'+avatar(r)+'<div><strong>'+E(r.name)+'</strong><small>'+E(r.email||'No email in profile')+'</small></div></div></td><td data-label="Sign-in">'+studentStatus(r)+'</td><td data-label="Lessons"><strong>'+r.completed+' / '+r.possible+'</strong><small class="tp-faint">'+r.foundationDone+' Foundation · '+r.weeklyDone+' Weekly</small></td><td data-label="Weekly progress"><div class="tp-progress-value">'+pct(r.weeklyDone,r.weeklyPossible)+'%</div>'+progressBar(r.weeklyDone,r.weeklyPossible)+'</td><td data-label="Self-reported scores">'+grade(r)+'</td><td><button type="button" class="tp-link" data-tp-student="'+E(r.uid)+'">View profile →</button></td></tr>'}).join('')+'</tbody></table></div>';
  }
  function studentsContent(){var rows=filtered();return '<div class="tp-section-head"><div><h3>Student directory</h3><p>'+rows.length+' of '+records.length+' students</p></div></div>'+summaryTable(rows)}
  function resultsContent(){var rows=filtered();return '<div class="tp-section-head"><div><h3>Results and performance</h3><p>Scores are entered by students after external correction; they are not verified grades.</p></div></div>'+
    (rows.length?'<div class="tp-table-wrap"><table class="tp-table tp-results-table"><thead><tr><th>Student</th><th>Submitted scores</th><th>Weighted average</th><th>Points earned</th><th>Foundation</th><th></th></tr></thead><tbody>'+
    rows.map(function(r){return '<tr><td data-label="Student">'+avatar(r)+' <strong>'+E(r.name)+'</strong></td><td data-label="Recorded scores">'+r.scored+'</td><td data-label="Self-reported average">'+grade(r)+'</td><td data-label="Points">'+r.scoreSum+' / '+r.scoreMaximum+'</td><td data-label="Foundation">'+r.foundationDone+' / 14</td><td><button type="button" class="tp-link" data-tp-student="'+E(r.uid)+'">Details →</button></td></tr>'}).join('')+'</tbody></table></div>':
    '<div class="tp-empty">No results match these filters.</div>');
  }
  function overview(){
    var rows=records.slice().sort((a,b)=>daysAgo(a.lastSeen)-daysAgo(b.lastSeen)).slice(0,5);
    const pending=assessmentState==='ready'?countPending()+' student/test pairs awaiting review'+(assessmentRows.length>=200?' (latest 200 submissions only)':''):assessmentState==='error'?'Records unavailable · open assessments':'Open assessment queue';
    return '<div class="tp-overview-grid"><section class="tp-card"><div class="tp-section-head"><div><h3>Learning progress</h3><p>Completion across registered students</p></div></div>'+progressMetric('French Foundations',total('foundationDone'),records.length*14)+progressMetric('Weekly curriculum',total('weeklyDone'),total('weeklyPossible'))+'</section><section class="tp-card"><div class="tp-section-head"><div><h3>Teaching priorities</h3><p>Focus on the next useful action.</p></div></div><div class="tp-priority-actions"><button type="button" data-tp-tab="tests">'+icon('tests')+'<span><strong>Assessments</strong><small>'+E(pending)+'</small></span>'+svgIcon('chevron')+'</button><button type="button" data-tp-tab="students">'+icon('users')+'<span><strong>Student learning progress</strong><small>Profiles and individual learning insights</small></span>'+svgIcon('chevron')+'</button><button type="button" data-tp-tab="results">'+icon('chart')+'<span><strong>Review recorded scores</strong><small>Self-reported written practice</small></span>'+svgIcon('chevron')+'</button></div></section></div><section class="tp-card"><div class="tp-section-head"><div><h3>Recent student sign-ins</h3><p>Sign-in dates are not a measure of study time.</p></div><button class="tp-link" data-tp-tab="students">View all →</button></div>'+summaryTable(rows)+'<div class="tp-admin-actions"><button type="button" id="tp-export-overview">'+svgIcon('download')+' Export CSV</button><button type="button" id="teacher-copy-link">'+svgIcon('link')+' Copy registration link</button></div></section>';
  }
  function detail(){
    var r=records.find(function(x){return x.uid===state.selected});
    if(!r)return '<div class="tp-card">Student record unavailable. <button type="button" class="tp-link" data-tp-tab="students">Back to students</button></div>';
    var foundation=r.foundation.map(function(d){
      return '<div class="tp-lesson '+(d.done?'is-done':'')+'"><span class="tp-lesson-index">'+d.day+'</span><div class="tp-lesson-info"><strong>'+E(d.title)+'</strong><small>'+E(d.total==null?d.answered+' answers saved':d.answered+' / '+d.total+' responses saved · '+d.correct+' correct')+'</small></div><span class="tp-chip '+(d.done?'active':'muted')+'">'+(d.done?'Completed':'Not complete')+'</span></div>';
    }).join('');
    var currentWeek=r.weekly.find(w=>w.lessons.some(d=>d.ready&&!d.done));
    var weekly=r.weekly.map(function(w){
      const content=w.lessons.map(function(d){
        var score=d.score===null?'No score':d.score+' / '+d.max;var completedDate='';if(d.done&&d.completedAt){var dt=new Date(d.completedAt);if(!Number.isNaN(dt.getTime()))completedDate=dt.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}
        return '<article class="tp-lesson '+(d.done?'is-done':'')+'"><span class="tp-lesson-index">'+d.day+'</span><div class="tp-lesson-info"><strong>'+E(d.title)+'</strong><small>'+E(score)+' · '+d.answers+' written answers · '+d.oral+' speaking tasks</small>'+
        (d.storyNotes?'<details class="tp-responses"><summary>View daily story notes</summary><div class="tp-response"><p>'+E(d.storyNotes)+'</p></div></details>':'')+(d.fields.length?'<details class="tp-responses"><summary>View '+d.fields.length+' saved written answer'+(d.fields.length===1?'':'s')+'</summary>'+d.fields.map(function(f){
          return '<div class="tp-response"><small>'+E(f.label)+' · '+E(f.prompt)+'</small><p>'+E(f.answer)+'</p></div>';
        }).join('')+'</details>':'')+'</div><span class="tp-chip '+(d.done?'active':'muted')+'">'+(d.done?(completedDate?'Completed on '+E(completedDate):'Completed · date not recorded'):d.ready?'Not complete':'Not released')+'</span></article>';
      }).join('');return historySection(r,w.id,w.title,w.lessons.filter(d=>d.done).length,w.lessons.length,content,w===currentWeek);
    }).join('');
    return '<button type="button" class="tp-back" data-tp-tab="students">← Back to students</button>'+
    '<section class="tp-card tp-profile"><div class="tp-profile-heading">'+avatar(r)+'<div><span class="tp-kicker">STUDENT PROFILE</span><h2>'+E(r.name)+'</h2><p>'+E(r.email||'Email unavailable')+'</p></div>'+studentStatus(r)+'</div>'+
    '<details class="tp-student-info"><summary>Student information</summary><dl class="tp-detail-grid"><div><dt>Date of birth</dt><dd>'+E(r.dob||'Not provided')+'</dd></div><div><dt>Last sign-in</dt><dd>'+E(fmtDate(r.lastSeen))+'</dd></div><div><dt>Progress synced</dt><dd>'+E(fmtDate(r.updatedAt))+'</dd></div><div><dt>Student ID</dt><dd class="tp-uid">'+E(r.uid)+'</dd></div></dl></details></section>'+
    '<div class="tp-metrics">'+metric('Weekly lessons',r.weeklyDone+'/'+r.weeklyPossible,pct(r.weeklyDone,r.weeklyPossible)+'% weekly completion','check')+
    metric('Foundation progress',r.foundationDone+'/14','Two beginner weeks','book')+metric('Recorded scores',r.scored,'Student-entered results','tests')+
    metric('Self-reported average',r.average===null?'—':r.average+'%',r.average===null?'No scores recorded':'Weighted written scores','chart')+'</div>'+
    analytics(r)+'<h3 class="tp-history-title">Curriculum history</h3>'+historySection(r,'foundations','French Foundations',r.foundationDone,14,foundation,false)+weekly;
  }
  function render(){
    if(!window.classroomIsTeacher)return '<section class="panel">Teacher access required.</section>';
    if(typeof queueMicrotask==='function'&&['overview','student','results'].includes(state.tab))queueMicrotask(refreshAssessments);
    return '<div class="teacher-portal" id="teacher-portal">'+(state.tab==='student'?'':'<section class="tp-hero"><div><span class="tp-kicker">MON ESPACE FRANÇAIS / EDUCATOR CONSOLE</span><h2>Teacher workspace<span>.</span></h2><p>Manage, assess and improve student learning.</p></div><div class="tp-hero-action"><button type="button" id="teacher-reload">↻ Refresh records</button><small>'+E(lastRefresh?'Updated '+fmtDate(lastRefresh):'Secure Firestore reporting')+'</small></div></section>')+(state.tab==='overview'?metrics():'')+tabbar()+
      (state.tab==='student'?detail():state.tab==='tests'?(window.classroomTeacherTestsView?.()||'<p>Tests loading…</p>'):state.tab==='announcements'?(window.classroomTeacherAnnouncementsView?.()||'<p>Announcements loading…</p>'):'<div class="tp-banner" role="status">'+E(note)+'</div>'+(state.tab==='overview'?overview():'<section class="tp-card">'+toolbar()+'<div id="tp-content">'+(state.tab==='students'?studentsContent():resultsContent())+'</div></section>'))+
      (['tests','announcements'].includes(state.tab)?'':'<p class="tp-disclaimer">Authorized teacher accounts only. Self-reported scores are separate from published assessment marks. Completion does not certify proficiency.</p>')+'</div>';
  }
  function updateContent(){
    var el=document.getElementById('tp-content');
    if(el)el.innerHTML=state.tab==='students'?studentsContent():resultsContent();
  }
  function changeTab(tab){
    if(!window.classroomIsTeacher)return;
    state.tab=tab;state.selected=null;window.classroomRefresh?.();
  }
  function csvCell(v){
    var s=String(v==null?'':v);
    if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  function exportCsv(){
    if(!window.classroomIsTeacher)return;
    var columns=['Student name','Email','Last sign-in','Foundation completed','Weekly completed','Total completed','Lessons available','Recorded scores','Self-reported weighted average %','Points earned','Points possible'];
    var data=records.map(function(r){return [r.name,r.email,fmtDate(r.lastSeen),r.foundationDone,r.weeklyDone,r.completed,r.possible,r.scored,r.average===null?'':r.average,r.scoreSum,r.scoreMaximum]});
    var csv='\uFEFF'+[columns].concat(data).map(function(row){return row.map(csvCell).join(',')}).join('\r\n');
    var url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    var anchor=document.createElement('a');anchor.href=url;anchor.download='french-classroom-student-report.csv';document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(function(){URL.revokeObjectURL(url)},1000);
  }
  document.addEventListener('click',function(event){
    if(!window.classroomIsTeacher || !event.target.closest('#teacher-portal'))return;
    var button=event.target.closest('button');if(!button)return;
    if(button.dataset.tpTab){changeTab(button.dataset.tpTab);return}
    if(button.dataset.tpStudent){state.selected=button.dataset.tpStudent;state.tab='student';window.classroomRefresh?.();window.scrollTo({top:0,behavior:'smooth'});return}
    if(button.id==='teacher-open-announcements'){changeTab('announcements');window.scrollTo({top:0,behavior:'smooth'});return}
    if(button.id==='teacher-reload'){window.classroomLoadStudents?.();return}
    if(button.id==='tp-export-overview'){exportCsv();return}
    if(button.id==='tp-export-student'){exportStudent();return}
    if(button.id==='tp-print-student'){exportStudent(true);return}
    if(button.id==='teacher-copy-link'){
      var url='https://github505050.github.io/french-classroom/';
      if(navigator.clipboard?.writeText){navigator.clipboard.writeText(url).then(function(){button.textContent='✓ Link copied'},function(){button.textContent=url})}
      else button.textContent=url;
    }
  });
  document.addEventListener('input',function(event){
    if(!window.classroomIsTeacher)return;
    if(['tp-report-feedback','tp-report-target'].includes(event.target.id)&&state.selected){const old=reportDrafts.get(state.selected)||{};old[event.target.id==='tp-report-feedback'?'feedback':'target']=event.target.value;reportDrafts.set(state.selected,old);return}
    if(event.target.id!=='tp-search')return;
    state.query=event.target.value;updateContent();
  });
  document.addEventListener('change',function(event){
    if(!window.classroomIsTeacher)return;
    if(event.target.id==='tp-status'){state.status=event.target.value;updateContent()}
    if(event.target.id==='tp-sort'){state.sort=event.target.value;updateContent()}
  });
  document.addEventListener('toggle',function(event){if(window.classroomIsTeacher&&state.selected&&event.target.dataset?.tpHistory)openHistory.set(state.selected+'|'+event.target.dataset.tpHistory,event.target.open)},true);
  window.classroomTeacherPortal={render:render,setData:setData,setStatus:setStatus,clear:clear,recompute:recompute,exportCsv:exportCsv,compute:compute,skillRows:skillRows,uniqueAssessments:uniqueAssessments};
})();