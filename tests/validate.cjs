'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const html=read('index.html'),teacher=read('teacher-dashboard.js'),found=read('foundations.js');
test('script integrity and PWA update',()=>{
  assert.match(html,/teacher-dashboard\.css/);
  assert.match(html,/<script src="\.\/teacher-dashboard\.js(?:\?[^\"]+)?"><\/script>/);
  assert.match(html,/classroomGetSyllabus/);
  assert.match(found,/classroomFoundationOutline/);
  assert.match(read('sw.js'),/teacher-dashboard\.js/);
  assert.match(read('sw.js'),/teacher-dashboard\.css/);
  const core=JSON.parse(read('config.json'));
  assert.ok(core.weeks.length>0);
  core.weeks.forEach(path=>{
    const w=JSON.parse(read(path));
    assert.ok(w.id && w.title);
    assert.equal(w.days.length,7,'Exactly seven days per week');
    w.days.forEach((day,i)=>assert.ok(day.title,'Missing day title '+i));
  });
  assert.ok(JSON.parse(read('listening.json')));
  new vm.Script(teacher);
  new vm.Script(found);
  const inline=[...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
  assert.ok(inline.length>=2);
  inline.forEach((x,i)=>new vm.Script(x[1],{filename:'inline-'+i+'.js'}));
});
function mock(){
  let events={},refreshes=0;
  const doc={addEventListener:(type,fn)=>events[type]=fn,querySelector:()=>({})};
  const outlines=Array.from({length:14},(_,i)=>({title:'Foundation lesson '+(i+1),questionCount:2,answerSets:[['bonjour'],['merci']]}));
  const weeks=[{id:'week1',title:'A1 · Week 1',days:[{title:'Greetings',status:'ready',recall:Array(10).fill(['Word','Mot']),drills:[],sentences:[],changes:[],exit:[],oral:[['Speak']]}]}];
  while(weeks[0].days.length<7)weeks[0].days.push({title:'Day '+weeks[0].days.length,status:'coming_soon'});
  const window={classroomIsTeacher:true,classroomGetSyllabus:()=>weeks,classroomFoundationOutline:()=>outlines,classroomRefresh:()=>refreshes++};
  const env={window,document:doc,Date,Number,String,Object,Map,Array,Math,Set,Blob,URL,setTimeout,console};
  vm.runInNewContext(teacher,env);
  return {api:window.classroomTeacherPortal,window,events,getRefreshes:()=>refreshes};
}
test('teacher score calculations, foundation tracking and student data escaping',()=>{
  const {api}=mock();
  const entries={
    frenchportal_v2_week1_day1_completed:'yes',
    frenchportal_v2_week1_day1_score:'8',
    frenchportal_v1_week1_day1_recall_0:'Bonjour.',
    frenchportal_v1_week1_day1_oral_0:'1',
    french_foundations_v1_0_complete:'1',
    french_foundations_v1_13_q_0:'bonjour',
    french_foundations_v1_13_q_1:'Incorrect'
  };
  const row=api.compute({uid:'student-1',email:'student@school.ca',profile:{name:'<img src=x onerror=alert(1)>',email:'student@school.ca'},entries});
  assert.equal(row.completed,2);
  assert.equal(row.foundationDone,1);
  assert.equal(row.weeklyDone,1);
  assert.equal(row.scored,1);
  assert.equal(row.average,80);
  assert.equal(row.foundation[13].correct,1);
  assert.equal(row.weekly[0].lessons[0].answers,1);
  assert.equal(row.weekly[0].lessons[0].oral,1);
  api.setData([{uid:'student-1',email:'student@school.ca',profile:{name:'<img src=x onerror=alert(1)>'},entries}]);
  const rendered=api.render();
  assert.ok(rendered.includes('&lt;img'));
  assert.ok(!rendered.includes('<img src=x'));
  assert.ok(rendered.includes('Teacher workspace'));
  assert.ok(rendered.includes('Lessons completed'));
  assert.ok(rendered.includes('Teacher workspace'));
});
test('no teacher UI for students, and invalid scores are excluded',()=>{
  const {api,window}=mock();
  const r=api.compute({uid:'x',profile:{name:'Student'},entries:{frenchportal_v2_week1_day1_score:'900',french_foundations_v1_0_complete:'1'}});
  assert.equal(r.scored,0);
  assert.equal(r.average,null);
  window.classroomIsTeacher=false;
  assert.match(api.render(),/Teacher access required/);
  api.setData([{uid:'secret',profile:{name:'Hidden'},entries:{}}]);
  assert.doesNotMatch(api.render(),/Hidden/);
});
test('Firestore rules keep teacher reads and prevent student cross-account reads',()=>{
  const rules=read('firestore.rules');
  assert.match(rules,/function teacher\(\)/);
  assert.match(rules,/match \/profiles\/\{uid\}/);
  assert.match(rules,/match \/progress\/\{uid\}/);
  assert.match(rules,/allow list: if teacher\(\)/);
  assert.match(rules,/request\.auth\.uid == uid/);
  assert.match(rules,/allow write: if false/);
});

test('student experience upgrades are connected without changing source lessons',()=>{
  assert.ok(html.includes('classroom-polish.css'));
  assert.match(html,/mobile-learning-nav/);
  assert.match(html,/function practiceRoadmap/);
  assert.match(html,/frenchportal_v2_saved_words/);
  assert.match(html,/function dailyScheduledRecall/);
  assert.match(html,/function dailyRecallPlan/);
  assert.doesNotMatch(html,/data-learning-revision/);
  assert.doesNotMatch(html,/function weeklyRevisionView/);
  assert.match(html,/frenchportal_v2_story_/);
  assert.match(html,/function restoreCurrentView/);
  const stories=JSON.parse(read('stories.json'));
  assert.deepEqual(stories.days.map(x=>x.day),[5,6,8,9,10,11,12,13,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35]);
  const announcements=JSON.parse(read('announcements.json'));
  assert.ok(Array.isArray(announcements.announcements));
  assert.ok(JSON.parse(read('audio/manifest.json')));
  assert.ok(read('sw.js').includes('classroom-polish.css'));
});
test('teacher profile handles story notes and completion dates safely',()=>{
  const {api}=mock();
  const entry={
    frenchportal_v2_week1_day1_completed:'yes',
    frenchportal_v2_week1_day1_completedAt:'2026-10-20T15:00:00.000Z',
    frenchportal_v2_story_week1_day1_writing:'<script>alert(1)</script>'
  };
  const row=api.compute({uid:'test-story',profile:{name:'Student'},entries:entry});
  assert.equal(row.weekly[0].lessons[0].storyNotes,'<script>alert(1)</script>');
  api.setData([{uid:'test-story',profile:{name:'Student'},entries:entry}]);
  const output=api.render();
  assert.equal(output.includes('<script>alert(1)</script>'),false);
});

test('redesigned Week 4 lesson schema and question-only assessment',()=>{
 const w=JSON.parse(read('weeks/week4.json'));assert.equal(w.id,'week4');
 assert.deepEqual(w.days.map(x=>x.day),[22,23,24,25,26,27,28]);
 assert.deepEqual(w.days.map(x=>x.lessonType),['grammar','regular','regular','regular','regular','regular','assessment']);
 for(const d of w.days){assert.equal(d.requiredPath.reduce((n,x)=>n+x.minutes,0),30);assert.equal(d.exit.length,0);}
 for(const d of w.days.slice(1,6)){
  assert.equal(d.flashcards.length,5);assert.equal(d.recall.length,6);assert.equal(d.drills.length,6);
  assert.equal(d.sentences.length,6);assert.equal(d.changes.length,d.day>=26?10:8);assert.equal(d.oral.length,7);assert.equal(d.listening.questions.length,2);
  assert.ok(d.adjectives.length&&d.connector.fr&&d.roleplay.scenario);
 }
 const a=w.days[6].assessment;
 assert.equal(a.sections.reduce((n,s)=>n+s.marks,0),50);
 assert.equal(a.sections.reduce((n,s)=>n+s.minutes,0),30);
 for(const s of a.sections)assert.equal(s.items.reduce((n,q)=>n+q.marks,0),s.marks);
 assert.doesNotMatch(JSON.stringify(w.days[6]),/"answer"|"teacherPassage"/);
 const t=JSON.parse(read('tests.json')).tests.find(x=>x.id===a.testId);
 assert.equal(t.maxMarks,50);assert.equal(t.totalQuestions,20);assert.equal(t.sections.reduce((n,s)=>n+s.maxMarks,0),50);
 assert.doesNotMatch(JSON.stringify(t),/"answer"|"teacherPassage"/);
 assert.match(html,/redesign_/);assert.match(teacher,/redesign_/);
 assert.match(html,/Show full story in French/);assert.match(html,/Saved for teacher review/);
});

test('expanded learning days keep concise notes, story and speaking hints',()=>{const w=JSON.parse(read('weeks/week4.json'));for(const d of w.days.slice(0,6)){assert.equal(d.drills.length,6);assert.equal(d.sentences.length,6);assert.equal(d.changes.length,d.day>=26?10:8);assert.equal(d.oral.length,7);assert.equal(d.speakingHints.length,7);assert.ok(d.listening.englishStory&&d.listening.transcript&&d.noteSections.length);assert.ok(d.previousWrittenMax>0);assert.equal(d.scoreRevision,d.day>=26?'independent_qn_v1':'expanded')}});

test('redesigned story uses notebook only and gates reference answers',()=>{const story=html.split('\n').find(x=>x.startsWith('function rdListening(d){'));assert.ok(story);assert.doesNotMatch(story,/<textarea|data-response=/);assert.match(story,/answer in your notebook/);assert.match(story,/data-rd-transcript[^>]*disabled/);assert.match(story,/data-rd-check[^>]*disabled/);assert.match(story,/data-rd-play/);});

test('Week 5 approved lesson schema, cumulative review and assessment registration',()=>{
 const w=JSON.parse(read('weeks/week5.json')),a=w.days[6].assessment;
 assert.equal(w.id,'week5');assert.deepEqual(w.days.map(d=>d.day),[29,30,31,32,33,34,35]);
 assert.deepEqual(w.days.map(d=>d.lessonType),['grammar','regular','regular','regular','regular','regular','assessment']);
 assert.deepEqual(w.days.flatMap(d=>d.verbs.map(v=>v.fr)),['pouvoir','vouloir','devoir','attendre','savoir','connaître','voir','boire','venir','recevoir']);
 for(const d of w.days){assert.equal(d.requiredPath.reduce((n,x)=>n+x.minutes,0),30);assert.equal(d.exit.length,0);assert.deepEqual(d.spacedReview.dueDays,[1,3,7,14,30].map(i=>d.day-i).filter(n=>n>=1));}
 for(const d of w.days.slice(0,6)){assert.deepEqual([d.recall.length,d.drills.length,d.sentences.length,d.changes.length,d.oral.length,d.speakingHints.length,d.flashcards.length],[6,6,6,10,7,7,5]);assert.ok(d.noteSections.length&&d.listening.englishStory&&d.listening.transcript&&d.listening.questions.length===2&&d.previousWrittenMax>0);assert.equal(d.scoreRevision,'independent_qn_v1');}
 assert.equal(a.sections.reduce((n,s)=>n+s.marks,0),50);assert.equal(a.sections.reduce((n,s)=>n+s.minutes,0),30);
 for(const s of a.sections)assert.equal(s.items.reduce((n,q)=>n+q.marks,0),s.marks);
 const t=JSON.parse(read('tests.json')).tests.find(x=>x.id===a.testId);assert.equal(t.totalQuestions,20);assert.equal(t.maxMarks,50);assert.deepEqual(t.sections.map(s=>s.questions.map(q=>[q.prompt,q.marks])),a.sections.map(s=>s.items.map(q=>[q.prompt,q.marks])));
 assert.doesNotMatch(JSON.stringify(w.days[6]),/"answer"|"teacherPassage"/);assert.doesNotMatch(JSON.stringify(t),/"answer"|"teacherPassage"/);
 assert.match(html,/a.writtenRubric/);assert.match(html,/a.testTitle/);
});

test('per-key progress merge retains unrelated changes and overlapping versions',()=>{
 const {mergeProgress}=require('../learning-core.js');
 assert.deepEqual(mergeProgress({a:'old',b:'old'},{a:'new',b:'old'},{a:'old',b:'remote'}),{merged:{a:'new',b:'remote'},conflicts:{}});
 assert.deepEqual(mergeProgress({a:'old'},{a:'local'},{a:'cloud'}),{merged:{a:'cloud'},conflicts:{a:{local:'local',cloud:'cloud'}}});
 assert.deepEqual(mergeProgress(null,{a:'local'},{b:'cloud'}).merged,{a:'local',b:'cloud'});
 assert.deepEqual(mergeProgress({a:'old'},{},{a:'old'}).merged,{});
});
test('review intervals and reset',()=>{const {initialReview,afterReview}=require('../learning-core.js'),d=86400000,n=1000000000;let r=initialReview(n);assert.equal(r.due,n+d);for(const i of [3,7,14,30]){r=afterReview(r,true,r.due);assert.equal(r.due,n+d*i)}assert.equal(afterReview(r,true,r.due).due,null);assert.equal(afterReview(r,false,n).due,n+d)});
test('legacy Firestore rule has complete anchored test ID pattern',()=>{assert.match(read('firestore.rules'),/testId\.matches\('\^\[A-Za-z0-9_-\]\{1,75\}\$'\)/)});

test('teacher analytics keeps written scores separate from observed speaking',()=>{
 const {api}=mock();
 const rows=api.skillRows([{row:{result:{sectionScores:{oral:4,speaking:9,grammar:7}}},test:{sections:[{id:'oral',maxMarks:4},{id:'speaking',maxMarks:15},{id:'grammar',maxMarks:10}]}}]);
 assert.equal(rows.find(x=>x.label==='Speaking').earned,9);
 assert.equal(rows.find(x=>x.label==='Speaking').max,15);
 assert.equal(rows.find(x=>x.label==='Listening').max,0);
 const r=api.compute({uid:'x',entries:{frenchportal_v2_week1_day1_completed:'yes'}});
 assert.equal(r.weeklyPossible,1);assert.equal(r.weeklyDone,1);
 assert.equal(api.uniqueAssessments([{ownerUid:'x',testId:'t',submittedAt:{seconds:1}},{ownerUid:'x',testId:'t',submittedAt:{seconds:2}}]).length,1);
});

test('due review prioritizes unresolved mistakes without changing the two-question lesson limit',()=>{
 const {reviewPriority,progressSize}=require('../learning-core.js');
 const questions=[{day:1,record:{due:1,outcome:'match'}},{day:3,record:{due:3,outcome:'review'}},{day:2,record:{due:2,outcome:'match',hadMismatch:true}}];
 assert.deepEqual(questions.sort(reviewPriority).map(q=>q.day),[3,2,1]);
 assert.ok(progressSize({answer:'école'})>JSON.stringify({answer:'école'}).length);
});
test('teacher assessment deduplication supports ISO dates and timestamp records',()=>{
 const {api}=mock(),a={id:'new',ownerUid:'s',testId:'t',submittedAt:'2026-12-05T10:00:00Z'},b={id:'old',ownerUid:'s',testId:'t',submittedAt:'2026-12-04T10:00:00Z'};
 assert.equal(api.uniqueAssessments([a,b])[0].id,'new');
 assert.equal(api.uniqueAssessments([b,a])[0].id,'new');
});
test('PWA precache includes every exact local versioned script and stylesheet',()=>{
 const source=read('sw.js'),versioned=JSON.parse(source.match(/const VERSIONED = (\[[^\n]+\]);/)[1]);
 for(const m of html.matchAll(/(?:src|href)="(\.\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g))assert.ok(versioned.includes(m[1]),m[1]);
 assert.match(source,/keys\.filter\(k => k\.startsWith\('mon-francais-shell-'\)/);
 assert.match(source,/request\.headers\.has\('range'\)/);
 assert.match(source,/try\{await cache\.put/);
});

test('listening warm-up does not count seeks, pauses, or hidden timer gaps',()=>{
 const source=html.match(/function warmupPlaybackCredit\([^]*?\n\}/)[0];
 const credit=new Function(source+';return warmupPlaybackCredit')();
 assert.equal(credit(1,1.25,.25,1),.25);
 assert.equal(credit(1,100,.25,1),0);
 assert.equal(credit(8,2,.25,1),0);
 assert.equal(credit(2,2,.25,1),0);
 assert.equal(credit(1,4,3,1),0);
 assert.equal(credit(1,1.5,.25,2),.25);
 assert.match(html,/function warmupLocked/);
 assert.match(html,/listeningWarmupComplete/);
 const library=JSON.parse(read('listening.json'));
 for(const week of [4,5]){
  const w=JSON.parse(read('weeks/week'+week+'.json'));
  for(const d of w.days.filter(d=>d.day>=25&&d.lessonType!=='assessment')){
   assert.equal(d.requiredPath[0].activity,'Easy French video');
   assert.equal(d.requiredPath.reduce((n,x)=>n+x.minutes,0),30);
   assert.equal(library.weeks.find(x=>x.weekId===w.id).days.find(x=>x.day===d.day).videos.length,1);
  }
 }
});

test('video warm-up and original story translation are independent required sections',()=>{
 assert.match(html,/story:\{label:'Story translation'/);
 assert.match(html,/if\(id==='story'\)return rd\?rdListening\(d\):storyView\(\)/);
 for(const week of [4,5]){const w=JSON.parse(read('weeks/week'+week+'.json'));for(const d of w.days.filter(d=>d.day>=25&&d.lessonType!=='assessment')){assert.equal(d.requiredPath[0].activity,'Easy French video');assert.equal(d.requiredPath.at(-1).activity,'Story / listening');assert.equal(d.requiredPath.at(-1).minutes,5);assert.ok(d.listening.englishStory&&d.listening.transcript);}}
});

test('unique video coverage cannot be inflated by repeating a watched segment',()=>{
 const code=html.match(/function warmupMergeRanges\([^]*?\n\}/)[0]+'\n'+html.match(/function warmupWatched\([^]*?\n(?=function warmupReadVideo)/)[0];
 const {merge,watched}=new Function(code+';return {merge:warmupMergeRanges,watched:warmupWatched}')();
 let ranges=merge([],0,20);ranges=merge(ranges,0,20);ranges=merge(ranges,10,30);
 assert.equal(watched(ranges,100),30);ranges=merge(ranges,70,100);assert.equal(watched(ranges,100),60);
 assert.match(html,/warmupRun\.seconds>=warmupRun\.duration\*\.70/);
 assert.match(html,/if\(route==='video'\)/);
 for(const week of [4,5])for(const d of JSON.parse(read('weeks/week'+week+'.json')).days.filter(d=>d.day>=25&&d.lessonType!=='assessment')){assert.equal(d.requiredPath[0].variableDuration,true);assert.equal(d.requiredPath[0].minutes,0)}
});


test('independent English question and negative practice from Day 26',()=>{
 const days=[4,5].flatMap(w=>JSON.parse(read('weeks/week'+w+'.json')).days);
 const changed=days.filter(d=>d.changesRevision);
 assert.deepEqual(changed.map(d=>d.day),[26,27,29,30,31,32,33,34]);
 const prompts=new Set(),types={};
 for(const d of changed){
  assert.equal(d.changes.length,10);
  assert.equal(d.archivedChanges.length,8);
  assert.equal(d.previousExpandedWrittenMax,26);
  assert.equal(d.scoreRevision,'independent_qn_v1');
  assert.ok(d.requiredPath.some(s=>s.selection.includes('D1–D10')));
  d.changes.forEach((q,i)=>{
   assert.ok(!prompts.has(q.prompt));prompts.add(q.prompt);
   assert.doesNotMatch(q.prompt,/est-ce que|ne…pas|qu’est-ce que|Make negative|Ask WHICH/i);
   assert.ok(q.accept.includes(q.answer)&&q.explanation);
   assert.equal(q.prompt.endsWith('?'),i<5);
   assert.equal(q.answer.endsWith('?'),i<5);
   if(i>=5)assert.ok(['pas','jamais'].includes(q.skill));
   if(d.day>=29)types[q.skill]=(types[q.skill]||0)+1;
  });
 }
 assert.equal(prompts.size,80);
 for(const type of ['where','when','how','why','what','who subject','who object','with whom','how many','how much','which','what time','yes/no','origin'])assert.ok(types[type]>=2,type);
 assert.equal(types.pas,18);assert.equal(types.jamais,12);
 assert.match(html,/function answerStorageKey/);assert.match(teacher,/Archived D/);
});


test('communication coaching stays within the time cap and preserves assessment structure',()=>{
 for(const week of [6,7]){const w=JSON.parse(read('weeks/week'+week+'.json'));assert.equal(w.days.length,7);for(const d of w.days){assert.equal(d.requiredPath.reduce((a,p)=>a+p.minutes,0),30);assert.equal(d.exit.length,0);if(d.lessonType==='assessment'){assert.ok(d.communicationReview.anchor);assert.equal(d.assessment.totalMarks,50);continue;}const c=d.communicationCoach;assert.equal(c.chunks.length,2);assert.ok(c.repair.fr&&c.pronunciation.examples.length&&c.transfer&&c.flex);assert.equal(d.oral.length,5);assert.equal(d.sentences.length,5);assert.ok(d.listening.englishStory&&d.listening.transcript);}
 assert.equal(w.days.filter(d=>d.practiceFormat==='guided_story_v3').length,6);}
 assert.match(html,/function coachPreviousError/);assert.match(html,/function coachSpeak/);assert.match(html,/function coachWriting/);assert.match(teacher,/coacherror/);
});


test('Weeks 6–7 provide layered beginner-friendly grammar explanations',()=>{
 for(const week of [6,7]){const w=JSON.parse(read('weeks/week'+week+'.json'));for(const d of w.days.filter(d=>d.lessonType!=='assessment')){const n=d.teachingNotes;assert.ok(n.goal&&n.takeaway);assert.ok(n.core.length>=3);assert.ok(n.core.some(s=>/mistake/i.test(s.title)));assert.ok(n.reference.length&&n.referenceTables.length&&n.checks.length);for(const t of [...n.tables,...n.referenceTables]){assert.ok(t.headers.length);assert.ok(t.rows.every(r=>r.length===t.headers.length));}for(const c of n.checks)assert.ok(c.prompt&&c.answer&&c.why);assert.equal(d.requiredPath.reduce((a,p)=>a+p.minutes,0),30);}}
 assert.match(html,/function teachingNotes\(d\)/);assert.match(html,/Reveal after answering aloud/);assert.match(html,/Extra explanation and reference tables/);
});


test('guided practice keeps five writing and five speaking questions, richer stories and previous score keys',()=>{
 for(const week of [6,7]){const w=JSON.parse(read('weeks/week'+week+'.json'));for(const d of w.days.filter(d=>d.lessonType!=='assessment')){assert.equal(d.sentences.length,5);assert.equal(d.oral.length,5);assert.ok(d.sentences.slice(0,3).every(q=>q.prompt.startsWith('Translate: ')));assert.ok(d.sentences.slice(3).every(q=>q.assessment==='teacher'));assert.ok(d.oral.every(q=>q.length===2&&q[0]&&q[1]));assert.ok(d.listening.englishStory&&d.listening.transcript.split(/\s+/).length>=45);assert.equal(d.listening.questions.length,2);assert.equal(d.previousPracticeScore.max,d.recall.length+d.drills.length+d.archivedSentences.length+d.changes.length);assert.ok(d.sentencesRevision&&d.oralRevision&&d.listeningRevision);assert.equal(d.requiredPath.reduce((a,p)=>a+p.minutes,0),30);}}
 assert.match(html,/C\. Guided writing/);assert.match(html,/if\(d.practiceFormat\)return ''/);assert.match(teacher,/previousPracticeScore/);assert.match(teacher,/archivedSentences/);
});


test('upgraded lessons present verbs, vocabulary, adjectives and connector before grammar',()=>{
 const line=html.split('\n').find(l=>l.trim().startsWith('if(d.teachingNotes)return \'<div class="daily-lesson-material">'));
 assert.ok(line);assert.ok(line.indexOf('lesson-verbs')<line.indexOf('lesson-vocabulary'));assert.ok(line.indexOf('lesson-vocabulary')<line.indexOf('rdLanguage(d)'));assert.ok(line.indexOf('rdLanguage(d)')<line.indexOf('lesson-grammar'));
 for(const n of [6,7])for(const d of JSON.parse(read('weeks/week'+n+'.json')).days.filter(d=>d.lessonType!=='assessment')){assert.equal(d.verbs.length,2);assert.ok(d.vocab.length>=3&&d.adjectives.length>=1&&d.connector.fr);assert.equal(d.requiredPath.reduce((s,p)=>s+p.minutes,0),30);}
});


test('daily useful expressions share the vocabulary design',()=>{
 const line=html.split('\n').find(l=>l.startsWith('function coachLearn(d){'));
 assert.ok(line&&line.includes('daily-vocab daily-expressions')&&line.includes('dailyVocabulary(rows)'));
 for(const week of [6,7])for(const d of JSON.parse(read('weeks/week'+week+'.json')).days.filter(d=>d.lessonType!=='assessment')){const c=d.communicationCoach;assert.equal(c.chunks.length,2);assert.ok(c.chunks.every(x=>x.fr&&x.en));assert.ok(c.repair.fr&&c.repair.en);}
});
test('methodology v2 uses 18 regular lessons and protects assessments',()=>{
 const all=[1,2,3,4,5,6,7].flatMap(i=>JSON.parse(read('weeks/week'+i+'.json')).days);
 const updated=all.filter(d=>d.exerciseV2);assert.equal(updated.length,18);
 for(const d of all){
  const x=d.exerciseV2;if(d.day<=28||d.lessonType==='assessment'){assert.equal(x,undefined);continue}
  assert.ok(x);assert.equal(x.drills.length,10);assert.equal(x.sentences.length,12);
  assert.equal(x.sentences.filter(q=>q.part==='B').length,10);
  assert.equal(x.sentences.filter(q=>q.part==='C').length,2);
  assert.equal(x.changes.length,10);assert.ok(x.changes.slice(0,5).every(q=>q.prompt.endsWith('?')));assert.ok(x.changes.slice(5).every(q=>!q.prompt.endsWith('?')));
  assert.equal(x.oral.length,6);assert.equal(x.speakingHints.length,6);
  assert.equal(x.paragraph.wordCount,x.paragraph.english.trim().split(/\s+/).length);assert.ok(x.paragraph.wordCount>=70&&x.paragraph.wordCount<=80);
  assert.equal(!!x.writing,d.day>=36);assert.equal(x.recallPlan.length,15);assert.equal(new Set(x.recallPlan.map(i=>i.id)).size,15);assert.ok(x.recallPlan.every(i=>i.sourceDay<d.day));
 }
});
test('methodology overlay retains legacy data and notebook-first stage and scores',()=>{
 const script=html.slice(html.indexOf('function activateExerciseV2'),html.indexOf('function journeyStages(d)'));
 const context={journeySpec:{learn:{label:'Lesson'},practice:{label:'Practise'},speak:{label:'Speak'},story:{label:'Story'},finish:{label:'Finish'},listen:{label:'Listen'}},warmupRequired:d=>d.day<36,dailyVideoForDay:()=>false,esc:s=>String(s).replaceAll('<','&lt;'),questions:(kind,items)=>kind+':'+items.length,dailySpeaking:()=>'<speaking>'};
 vm.createContext(context);vm.runInContext(script,context);
 for(const n of [5,6,7]){
   const data=JSON.parse(read('weeks/week'+n+'.json'));
   for(const raw of data.days){
     const d=context.activateExerciseV2(raw);
     if(!raw.exerciseV2){assert.equal(d,raw);continue}
     const grammar=d.day===29, expectedRev=grammar?'methodology_v5_d29_grammar32':'methodology_v4_32', expectedAnswers=grammar?expectedRev:'methodology_v2';
     assert.equal(d.scoreRevision,expectedRev);assert.equal(d.drillsRevision,expectedAnswers);assert.equal(d.sentencesRevision,expectedAnswers);assert.equal(d.changesRevision,expectedAnswers);assert.equal(d.previousPracticeScore.max,grammar?32:47);assert.equal(d.day,raw.day);assert.equal(d.listening,raw.listening);
     if(grammar){assert.equal(d.previousPracticeScore.revision,'methodology_v4_32');assert.equal(d._legacyPreviousPracticeScore.revision,'methodology_v3_47');assert.equal(d.oralRevision,'methodology_v2');assert.match(context.methodologyContents(d,'practice'),/After practice — review your 10 grammar rules/);assert.match(context.methodologyCorrection(d,[],[]),/RULE TO CHECK:/);}
     assert.equal(d.drills.length+d.sentences.length+d.changes.length,32);assert.deepEqual(Array.from(d.recall),[]);
     assert.deepEqual(Array.from(context.methodologyStages(d),s=>s.id),[...(d.day<36?['listen']:[]),'learn','practice','speak','story',...(d.day>=36?['writing']:[]),'finish']);
     const story=context.methodologyContents(d,'story');assert.ok(story.includes(d.exerciseV2.paragraph.english));assert.ok(!story.includes(d.exerciseV2.paragraph.french));assert.match(story,/data-v2-paragraph-model disabled/);
     assert.match(context.methodologyCorrection(d,[],[]),/TOTAL WRITTEN SCORE: X \/ 32/);
   }
 }
});

test('notebook sentence-building prompts explicitly instruct writing, not speaking',()=>{
  for(const n of [5,6,7])for(const d of JSON.parse(read('weeks/week'+n+'.json')).days.filter(d=>d.exerciseV2)){
    for(const q of d.exerciseV2.sentences){
      assert.match(q.prompt,q.part==='C'?/^Write three linked sentences\b/:/\bWrite one (?:sentence|negative sentence|polite question)\b/, 'Day '+d.day+' '+q.part);
      assert.doesNotMatch(q.prompt,/\b(?:say|tell|speak|aloud)\b/i);
    }
  }
});

test('methodology themes recur and speaking follows five questions plus one connected retell',()=>{
 const categories=new Map(),prompts=new Set();
 for(const w of [5,6,7])for(const d of JSON.parse(read('weeks/week'+w+'.json')).days.filter(d=>d.exerciseV2)){
  const x=d.exerciseV2;
  assert.ok(x.theme&&x.themeCategory&&x.speakingContext.startsWith('Imagine '),'Day '+d.day);
  categories.set(x.themeCategory,(categories.get(x.themeCategory)||0)+1);
  assert.equal(x.oral.length,6);assert.equal(x.speakingHints.length,6);
  x.oral.slice(0,5).forEach(([q,a],i)=>{assert.match(q,/\?$/);assert.ok(a.trim());assert.ok(!prompts.has(q),'Repeated speaking prompt: '+q);prompts.add(q);assert.match(x.speakingHints[i],/^\([^()]+\)$/);});
  assert.match(x.oral[5][0],/Raconte toute la situation en reliant tes cinq réponses/);
  assert.ok(x.oral[5][1].split(/[.!?]/).filter(q=>q.trim()).length>=3);
 }
 assert.ok(categories.size>=4);assert.ok([...categories.values()].every(n=>n>=2),'Themes must recur');
 assert.match(html,/Today’s theme: /);
 assert.match(html,/if\(d.exerciseV2\)return '';/);
 assert.doesNotMatch(html,/Compare after notebook attempt|Suggested verbs \(optional\):/);
 assert.match(html,/data-v2-paragraph-model disabled>Show answer/);
});

test('expanded practice integrates fifteen embedded tracked review items with stable storage and labels',()=>{
 const ledger=JSON.parse(read('tests/expanded-recall-plan.json'));assert.equal(ledger.total,270);assert.equal(ledger.items.length,270);
 const ids=new Set(),newPrompts=new Set(),newAnswers=new Set(),priorPrompts=new Set(),priorAnswers=new Set();
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const daily=[5,6,7].flatMap(n=>JSON.parse(read('weeks/week'+n+'.json')).days).filter(d=>d.exerciseV2);
 for(const d of daily){const x=d.exerciseV2;for(const q of [...x.drills.slice(0,6),...x.sentences.slice(0,6),...x.changes]){priorPrompts.add(norm(q.prompt));priorAnswers.add(norm(q.answer));}}
 for(const d of daily){
  const x=d.exerciseV2,e=x.expandedPractice;
  const expectedRev=d.day===29?'methodology_v5_d29_grammar32':'methodology_v4_32';
  assert.equal(e.scoreRevision,expectedRev);assert.deepEqual(e.baseCounts,{A:10,B:10,C:2,questions:5,negatives:5});assert.equal(e.recallCount,15);assert.equal(e.previousTeachingDayCount,10);assert.equal(e.previousTeachingDay,[29,36,43].includes(d.day)?d.day-2:d.day-1);assert.equal(e.newAnswerRevision,expectedRev);assert.equal(x.archivedPractice47.scoreRevision,"methodology_v3_47");
  assert.equal(e.displayOrder.A.length,10);assert.deepEqual([...e.displayOrder.A].sort((a,b)=>a-b),Array.from({length:10},(_,i)=>i));
  assert.equal(e.displayOrder.B.length,10);assert.equal(e.displayOrder.C.length,2);assert.deepEqual(e.displayOrder.C,[4,5]);assert.deepEqual([...e.displayOrder.B,...e.displayOrder.C].sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i));
  assert.ok(e.displayOrder.B.every(i=>x.sentences[i].part==='B'));
  assert.deepEqual(ledger.items.filter(p=>p.day===d.day).map(({day,...p})=>p),x.recallPlan);
  assert.equal(x.recallPlan.filter(p=>p.allocation==='previous-teaching-day').length,10);
  assert.equal(x.recallPlan.filter(p=>p.allocation==='older').length,5);
  assert.equal(new Set(x.recallPlan.map(p=>p.storageKind+':'+p.storageIndex)).size,15);
  for(const p of x.recallPlan){
   assert.ok(!ids.has(p.id));ids.add(p.id);assert.ok(p.sourceDay<d.day);assert.ok(p.status.includes('not assessed'));
   if(p.allocation==='previous-teaching-day')assert.equal(p.sourceDay,e.previousTeachingDay);
   else assert.ok(p.sourceDay<e.previousTeachingDay);
   const q=x[p.storageKind][p.storageIndex];assert.ok(q.prompt&&q.answer);
   const key=p.storageKind==='drills'?'A':p.storageKind==='changes'?'D':q.part;
   assert.equal(p.displayId,key+(key==='D'?p.storageIndex+1:e.displayOrder[key].indexOf(p.storageIndex)+1));
  }
  for(const q of [...x.drills.slice(6),...x.sentences.slice(6)]){let p=norm(q.prompt),a=norm(q.answer);assert.ok(!priorPrompts.has(p)&&!newPrompts.has(p),'Duplicated new question '+q.prompt);assert.ok(!priorAnswers.has(a)&&!newAnswers.has(a),'Duplicated new model '+q.answer);newPrompts.add(p);newAnswers.add(a);}
 }
 assert.equal(newPrompts.size,180);
});


test('Day 29 grammar practice reviews all ten rules without overwriting old answer keys',()=>{
 const d=JSON.parse(read('weeks/week5.json')).days.find(d=>d.day===29),x=d.exerciseV2,e=x.expandedPractice,old=x.archivedPractice32;
 assert.equal(old.scoreRevision,'methodology_v4_32');assert.equal(old.answerRevision,'methodology_v2');assert.equal(old.newAnswerRevision,'methodology_v4_32');assert.equal(old.drills.length+old.sentences.length+old.changes.length,32);assert.equal(old.recallPlan.length,15);
 const displayed=[...e.displayOrder.A.map((n,i)=>['A'+(i+1),x.drills[n]]),...e.displayOrder.B.map((n,i)=>['B'+(i+1),x.sentences[n]]),...e.displayOrder.C.map((n,i)=>['C'+(i+1),x.sentences[n]]),...x.changes.map((q,i)=>['D'+(i+1),q])];
 assert.equal(e.grammarDiagnostic.length,10);assert.equal(new Set(e.grammarDiagnostic.map(r=>r.id)).size,10);
 for(const rule of e.grammarDiagnostic){assert.ok(rule.questions.length>=3);assert.deepEqual(rule.questions,displayed.filter(([,q])=>q.grammarTargets.includes(rule.id)).map(([id])=>id));}
 for(const [,q] of displayed){assert.ok(q.explanation.length>15);assert.ok(q.grammarTargets.length);assert.ok(q.grammarTargets.every(t=>e.grammarDiagnostic.some(r=>r.id===t)));}
 assert.match(teacher,/Archived 32-question/);assert.match(html,/Grammar rule:<\/strong>/);
});
