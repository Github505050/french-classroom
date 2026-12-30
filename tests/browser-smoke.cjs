'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const base='http://127.0.0.1:8090/';
const shots='artifacts';fs.mkdirSync(shots,{recursive:true});
const check=async(browser,device)=>{
 const isMobile=device==='mobile';
 const context=await browser.newContext({viewport:isMobile?{width:390,height:844}:{width:1365,height:768},deviceScaleFactor:1,serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 // Fake only the authenticated session; Firebase is tested separately with real accounts before release.
 await page.route(url=>url.origin===new URL(base).origin&&url.pathname==='/firebase-auth.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:'/* isolated UI smoke test */'}));
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.locator('#auth-loading').waitFor({state:'visible'});
 assert.equal(await page.locator('.startup-tower path[pathLength="1"]').count(),2);
 assert.match(await page.locator('#startup-status').innerText(),/Checking your account/);
 assert.equal(await page.locator('#startup-retry').isVisible(),false);
 assert.equal(await page.locator('#auth-gate').isVisible(),false);
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('.startup-tower path').first().evaluate(el=>getComputedStyle(el).strokeDashoffset),'0px');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.screenshot({path:path.join(shots,'startup-'+device+'.png'),fullPage:false});

 await page.waitForFunction(()=>window.classroomTeacherPortal && window.classroomFoundationOutline && window.classroomGetSyllabus()?.length>=5,{timeout:20000});
 await page.waitForFunction(()=>!document.body.classList.contains('startup-lessons'));
 // When auth resolves without a signed-in user, show the existing sign-in form immediately.
 await page.evaluate(()=>document.body.classList.remove('auth-checking'));
 await page.locator('#auth-loading').waitFor({state:'hidden'});
 assert.equal(await page.locator('#auth-gate').isVisible(),true);
 // If authenticated while lessons are still loading, only the startup screen is shown.
 await page.evaluate(()=>{document.body.classList.remove('classroom-locked');document.body.classList.add('startup-lessons')});
 await page.locator('#auth-loading').waitFor({state:'visible'});
 assert.doesNotMatch(await page.locator('#startup-status').innerText(),/Checking your account/);
 await page.evaluate(()=>document.body.classList.remove('startup-lessons'));
 await page.locator('#auth-loading').waitFor({state:'hidden'});
 assert.equal(await page.locator('#auth-loading').evaluate(el=>getComputedStyle(el).pointerEvents),'none');

 await page.evaluate(()=>{
   document.body.classList.remove('classroom-locked','auth-checking');
   window.classroomTestUploads={teacherList:async()=>[{id:'mock-published',ownerUid:'student-test-1',testId:'week4-day28-cumulative-oral',submittedAt:{seconds:1},result:{status:'published',total:36,sectionScores:{recall:4,grammar:8,sentences:4,reading:4,listening:3,writing:3,speaking:10},feedback:'Practise spontaneous answers.',publishedAt:'2026-12-01'}},{id:'mock-pending',ownerUid:'student-test-2',testId:'week4-day28-cumulative-oral',submittedAt:{seconds:2},result:null}]};
   window.classroomTeacherDashboard=()=>window.classroomTeacherPortal.render();
   window.classroomSetTeacherRole(true);
   window.classroomSetSection('teacher');
   window.classroomTeacherPortal.setData([
     {uid:'student-test-1',email:'amelie@example.org',profile:{name:'Amélie Martin',email:'amelie@example.org',dob:'2001-02-03'},entries:{
       french_foundations_v1_0_complete:'1',
       french_foundations_v1_13_q_0:'bonjour',
       frenchportal_v2_week1_day1_completed:'yes',
       frenchportal_v2_week1_day1_score:'8'
     }},
     {uid:'student-test-2',email:'sam@example.org',profile:{name:'Sam Lee',email:'sam@example.org'},entries:{}}
   ]);
 });
 await page.locator('#teacher-portal').waitFor();
 assert.match(await page.locator('#teacher-portal').innerText(),/Teacher workspace/);
 assert.equal(await page.locator('#navigation [data-section="teacher"] .classroom-nav-icon svg').count(),1);
 assert.equal(await page.locator('#navigation [data-section="teacher"]').getAttribute('aria-current'),'page');
 assert.match(await page.locator('#teacher-portal').innerText(),/Student profiles|Students/);
 assert.equal(await page.locator('.tp-tabbar button').count(),5);
 assert.equal(await page.locator('.tp-progress-metric').count(),2);
 await page.waitForFunction(()=>document.querySelector('.tp-priority-actions')?.textContent.includes('1 student/test pairs awaiting review'));
 assert.doesNotMatch(await page.locator('#teacher-portal').innerText(),/Edit announcements on GitHub/);
 await page.screenshot({path:path.join(shots,'teacher-'+device+'.png'),fullPage:true});
 await page.locator('[data-tp-tab="students"]').first().click();
 await page.locator('#tp-search').fill('Amélie');
 assert.match(await page.locator('#tp-content').innerText(),/Amélie Martin/);
 assert.doesNotMatch(await page.locator('#tp-content').innerText(),/Sam Lee/);
 await page.locator('[data-tp-student="student-test-1"]').first().click();
 assert.match(await page.locator('#teacher-portal').innerText(),/Amélie Martin/);
 assert.equal(await page.locator('.tp-student-info').evaluate(el=>el.open),false);
 await page.locator('.tp-student-info summary').click();
 assert.match(await page.locator('.tp-student-info').innerText(),/Date of birth/);
 assert.equal(await page.locator('[data-tp-history="foundations"]').evaluate(el=>el.open),false);
 assert.equal(await page.locator('[data-tp-history="week1"]').evaluate(el=>el.open),true);
 assert.equal(await page.locator('.tp-tabbar button').count(),5);
 assert.match(await page.locator('.tp-analytics').innerText(),/Learning performance/);
 assert.equal(await page.locator('.tp-hero').count(),0);
 assert.match(await page.locator('.tp-chart-values').last().innerText(),/72%/);
 await page.locator('.tp-analytics-detail').first().locator('summary').click();
 assert.match(await page.locator('.tp-skill').filter({hasText:'Speaking'}).innerText(),/10 \/ 15/);
 await page.locator('.tp-analytics-detail').first().locator('summary').click();
 await page.locator('.tp-analytics-detail').last().locator('summary').click();
 await page.locator('#tp-report-target').fill('Practise five spontaneous questions.');
 const report=page.waitForEvent('download');
 await page.locator('#tp-export-student').click();
 assert.equal((await report).suggestedFilename(),'french-classroom-progress-report.txt');
 await page.screenshot({path:path.join(shots,'teacher-profile-'+device+'.png'),fullPage:true});
 assert.match(await page.locator('#teacher-portal').innerText(),/French Foundations/);
 await page.locator('[data-tp-tab="students"]').first().click();
 assert.match(await page.locator('#teacher-portal').innerText(),/Student directory/);
 await page.evaluate(()=>{window.classroomSetTeacherRole(false);window.classroomSetSection('home')});
 assert.ok(await page.locator('.classroom-home').count()>0,'Student home should remain available');
 assert.equal(await page.locator('#auth-loading').isVisible(),false,'Startup does not replay during menu navigation');
 assert.equal(await page.locator('#navigation [data-section="teacher"]').count(),0);
 assert.equal(await page.locator('#navigation .navbtn[data-nav-tone]').count(),7);
 assert.equal(await page.locator('#navigation .classroom-nav-icon svg').count(),7);
 const colors=await page.locator('#navigation .navbtn:not(.active) .classroom-nav-icon').evaluateAll(els=>els.map(el=>getComputedStyle(el).backgroundColor));
 assert.equal(new Set(colors).size,6,'All inactive navigation icons have different rendered colors');
 assert.equal(await page.locator('#foundations-nav .classroom-nav-icon').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(108, 57, 157)');
 assert.equal(await page.locator('#navigation [data-section="lessons"] .classroom-nav-icon').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(23, 109, 85)');
 assert.equal(await page.locator('#navigation .classroom-nav-label').first().evaluate(el=>getComputedStyle(el).overflowWrap),'normal');

 assert.equal(await page.locator('#navigation [data-section="home"]').getAttribute('aria-current'),'page');
 if(!isMobile){
   assert.equal(await page.locator('#navigation').isVisible(),true);
   for(const width of [1365,1024]){
     await page.setViewportSize({width,height:768});
     const metrics=await page.locator('#navigation .classroom-nav-label').evaluateAll(els=>els.map(el=>({label:el.textContent,scroll:el.scrollWidth,width:el.clientWidth,wordBreak:getComputedStyle(el).wordBreak})));
     assert.ok(metrics.every(m=>m.scroll<=m.width+1&&m.wordBreak==='normal'),'Sidebar labels must fit without splitting: '+JSON.stringify(metrics));
   }
   await page.setViewportSize({width:1365,height:768});
   await page.screenshot({path:path.join(shots,'sidebar-desktop.png'),fullPage:false});

   await page.locator('#navigation [data-section="listening"]').click();
   assert.equal(await page.locator('#navigation [data-section="listening"]').getAttribute('aria-current'),'page');
   await page.locator('#navigation [data-section="lessons"]').click();
   assert.equal(await page.locator('#navigation [data-section="lessons"]').getAttribute('aria-current'),'page');
   await page.locator('#navigation [data-section="home"]').click();
 }

 assert.equal(await page.locator('.classroom-ring').count(),1,'Weekly progress dial should appear');
 assert.equal(await page.locator('.app-quick-item').count(),4,'Home should have its four current learning shortcuts');
 assert.equal(await page.locator('[data-learning-revision],.learning-due').count(),0);
 // Cross-week recommendation is independent of the currently selected week.
 await page.evaluate(()=>{for(let i=1;i<=7;i++)localStorage.setItem('frenchportal_v2_week1_day'+i+'_completed','yes');window.classroomRefresh()});
 assert.equal(await page.locator('[data-continue-day]').getAttribute('data-continue-week'),'1');
 assert.match(await page.locator('[data-continue-day]').innerText(),/Open Day 8/);
 await page.locator('[data-continue-day]').click();
 assert.match(await page.locator('.journey-kicker').innerText(),/DAY 8/);
 assert.equal(await page.locator('.journey-step').count()>0,true);
 await page.evaluate(()=>{for(let i=1;i<=7;i++)localStorage.removeItem('frenchportal_v2_week1_day'+i+'_completed');window.classroomSetSection('home')});

 assert.equal(await page.locator('.app-quick-item').count(),4);
 assert.equal(await page.locator('.app-stats .app-stat').count(),3,'Streak, weekly, course progress must be shown');
 assert.equal(await page.locator('.app-student-illustration svg.home-student-svg').count(),1,'Existing student illustration is inline for layer animation');
 assert.equal(await page.locator('.home-paris-tower path[pathLength="1"]').count(),3);
 assert.equal(await page.locator('.home-week-journey [data-week-day]').count(),7);
 assert.equal(await page.locator('.app-home [data-home-count]').count(),3);
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-home-count]')].every(el=>el.textContent===el.dataset.homeCount+(el.dataset.homeSuffix||'')));
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.evaluate(()=>window.classroomRefresh());
 assert.equal(await page.locator('.home-card-shine').evaluate(el=>getComputedStyle(el).display),'none');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.screenshot({path:path.join(shots,'home-'+device+'.png'),fullPage:true});
 if(isMobile){
   const nav=page.locator('.mobile-learning-nav');
   assert.equal(await nav.isVisible(),true,'Five-tab mobile navigation should be visible');
   assert.equal(await nav.locator('.mobile-learn-tab').count(),5);
   await page.locator('[data-mobile-action="lessons"]').click();
   assert.match(await page.locator('#main').innerText(),/Weekly practice/);
   await page.locator('[data-mobile-action="home"]').click();
   assert.equal(await page.locator('.app-featured').count(),1,'Home should restore via app navigation');
 }
 await page.locator('[data-go="foundations"]').first().click();
 await page.locator('#foundation-week-select').waitFor();
 assert.equal(await page.locator('#foundations-nav').getAttribute('aria-current'),'page');
 await page.locator('#foundation-week-select').selectOption('1');
 assert.match(await page.locator('#foundation-lesson').innerText(),/DAY 8/);
 await page.locator('#foundation-back-home').click();
 assert.ok(await page.locator('.classroom-home').count()>0,'Foundation back to home must work');
 await page.evaluate(()=>window.classroomSetSection('weekoverview'));
 assert.match(await page.locator('#main').innerText(),/Weekly practice/);
 await page.locator('[data-back-section="home"]').first().click();
 assert.ok(await page.locator('.classroom-home').count()>0);

// Unified daily page: every section contains its full set of questions.
await page.evaluate(()=>{window.classroomSetSection('weekoverview')});
await page.locator('[data-app-week="1"]').click();
assert.equal((await page.locator('.app-week-list .app-lesson-number').first().innerText()).trim(),'8');
await page.locator('[data-app-week="0"]').click();
await page.locator('[data-day="4"]').first().click();
assert.ok(await page.locator('.journey-step').count()>=3);
assert.equal(await page.locator('.journey-body:visible').count(),0);
assert.equal(await page.getByRole('button',{name:'Focus mode',exact:true}).count(),0);
assert.equal(await page.getByRole('button',{name:'All questions',exact:true}).count(),0);
assert.equal(await page.getByRole('button',{name:'All lesson notes',exact:true}).count(),0);
await page.screenshot({path:path.join(shots,'day-lesson-'+device+'.png'),fullPage:true});
await page.locator('[data-journey-open="learn"]').click();
assert.equal(await page.locator('#daily-story').isVisible(),false);
assert.equal(await page.locator('#journey-body-learn #daily-story').count(),0);
await page.locator('#journey-body-learn [data-journey-next]').click();
assert.ok(await page.locator('#journey-body-practice .wp-question:visible').count()>1);
await page.evaluate(()=>{localStorage.setItem('frenchportal_v2_learning_week1_day1_drills_0',JSON.stringify({stage:0,anchor:Date.now()-86400000,due:Date.now()-1000,outcome:'match',checkedAt:Date.now()-86400000,attempts:1}));window.classroomRefresh()});
await page.locator('[data-journey-open="recall"]').click();
assert.equal(await page.locator('#journey-body-recall #daily-scheduled-recall').isVisible(),true);
assert.equal(await page.locator('#journey-body-recall').evaluate(el=>el.classList.contains('motion-opening')),true);
const flip=page.locator('#flashcard');
assert.equal(await flip.getAttribute('aria-pressed'),'false');
await page.locator('#stage-flashcards .fc-controls [data-card-flip]').click();
assert.equal(await flip.getAttribute('aria-pressed'),'true');
assert.equal(await flip.locator('.daily-flip-back').getAttribute('aria-hidden'),'false');
await flip.click();
assert.equal(await flip.getAttribute('aria-pressed'),'false');
await page.emulateMedia({reducedMotion:'reduce'});
assert.equal(await flip.locator('.daily-flip-inner').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
await page.emulateMedia({reducedMotion:'no-preference'});

assert.equal(await page.locator('#daily-scheduled-recall [data-daily-review-key]').count(),1);
await page.locator('#daily-scheduled-recall textarea').fill('test');
await page.locator('[data-daily-review-check]').click();
assert.equal(await page.locator('[data-daily-review-check]').isDisabled(),true);
assert.equal(await page.locator('#daily-scheduled-recall .validation').evaluate(el=>el.classList.contains('motion-feedback')),true);
await page.locator('#response_recall_0').fill('test draft in French');
await page.locator('[data-journey-open="speak"]').click();
await page.locator('[data-oral-done="0"]').check();
await page.locator('[data-journey-open="listen"]').click();
assert.equal(await page.locator('.app-story-cover').count(),1);
assert.match(await page.locator('.story-text').innerText(),/J'habite dans un appartement/);
await page.locator('[data-story-slow]').click();
assert.equal(await page.locator('[data-story-slow]').getAttribute('aria-pressed'),'true');
await page.locator('[data-story-slow]').click();
await page.locator('.story-word').first().click();
await page.locator('#story-lookup button').last().click();
await page.evaluate(()=>localStorage.setItem('frenchportal_v2_saved_words',JSON.stringify([{fr:'maison',en:'house'}])));
await page.locator('#story-writing').fill('Je comprends cette histoire.');
assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v2_story_week1_day5_writing')),'Je comprends cette histoire.');
await page.locator('#journey-body-listen [data-journey-next]').click();
assert.equal(await page.locator('.wp-finish-card').count(),2);
await page.locator('#daily-score').fill('3.5');
await page.locator('[data-save-score]').click();
assert.equal(await page.locator('#daily-score').inputValue(),'3.5');
await page.locator('#journey-body-finish [data-complete]').click();
assert.match(await page.locator('.daily-completion-notice').innerText(),/Day 5 completed/);
assert.equal(await page.locator('.daily-confetti').count(),1);
await page.locator('#journey-body-finish [data-complete]').click();
assert.equal(await page.locator('.daily-completion-notice').count(),0);

await page.reload({waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>window.classroomGetSyllabus()?.length>=5,{timeout:20000});
await page.evaluate(()=>{document.body.classList.remove('classroom-locked','auth-checking');const gate=document.getElementById('auth-gate');if(gate){gate.hidden=true;gate.style.display='none'}});
assert.equal(await page.locator('#story-writing').inputValue(),'Je comprends cette histoire.');
assert.equal(await page.locator('#response_recall_0').inputValue(),'test draft in French');
assert.equal(await page.locator('#daily-score').inputValue(),'3.5');
assert.equal(await page.locator('[data-oral-done="0"]').isChecked(),true);
if(isMobile){
 await page.setViewportSize({width:320,height:740});
 await page.locator('[data-journey-open="practice"]').click();
 const narrow=await page.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));
 assert.ok(narrow.body<=narrow.viewport+3,'320px lesson must fit: '+JSON.stringify(narrow));
 await page.screenshot({path:path.join(shots,'weekly-practice-320px.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
}
else await page.screenshot({path:path.join(shots,'weekly-practice-desktop.png'),fullPage:true});
await page.evaluate(()=>window.classroomSetSection('progress'));
const visibility=await page.evaluate(()=>{const el=document.querySelector('[data-progress-tab="words"]');const box=el?.getBoundingClientRect();const chain=[];for(let n=el;n&&chain.length<8;n=n.parentElement){const c=getComputedStyle(n);const r=n.getBoundingClientRect();chain.push({tag:n.tagName,cls:n.className,display:c.display,visibility:c.visibility,opacity:c.opacity,rect:{x:r.x,y:r.y,w:r.width,h:r.height}})}return {body:document.body.className,section:location.hash,scrollY:window.scrollY,viewport:{w:innerWidth,h:innerHeight},box:box?{x:box.x,y:box.y,w:box.width,h:box.height}:null,chain}});
console.log('Progress navigation diagnostic:',JSON.stringify(visibility));
await page.screenshot({path:path.join(shots,'progress-debug-'+device+'.png'),fullPage:true});
await page.locator('.study-tabs').waitFor({state:'visible',timeout:5000});
await page.locator('[data-progress-tab="words"]').click();
assert.match(await page.locator('#main').innerText(),/My vocabulary notebook/);
assert.ok(await page.locator('.my-word').count()>0,'Saved vocabulary word should be visible');
assert.equal(await page.locator('[data-progress-tab="revision"]').count(),0,'No standalone revision tab');
await page.locator('#theme-toggle').click();
assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
await page.locator('#theme-toggle').click();
if(isMobile){
  assert.equal(await page.locator('.mobile-learning-nav').isVisible(),true);
  await page.locator('[data-mobile-action="home"]').click();
  assert.ok(await page.locator('.classroom-home').count()>0,'Mobile dock navigates home');
}
await page.screenshot({path:path.join(shots,'student-'+device+'.png'),fullPage:true});
 if(isMobile){await page.setViewportSize({width:320,height:740});await page.evaluate(()=>window.classroomSetSection('home'));const narrow=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(narrow.scroll<=narrow.width+3,'320px app layout must not overflow: '+JSON.stringify(narrow));await page.screenshot({path:path.join(shots,'home-narrow-'+device+'.png'),fullPage:true});await page.setViewportSize({width:390,height:844})}
 const dimensions=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));
 assert.ok(dimensions.scroll<=dimensions.width+3,'Unexpected horizontal overflow: '+JSON.stringify(dimensions));
 assert.equal(errors.length,0,'Uncaught first-party page errors: '+errors.join('; '));
 // Regression: simulate the screenshot's missing/outdated external stylesheet.
 // Core Home must still be attractive because its essential design is embedded in index.html.
 const fallback=await context.newPage();
 await fallback.route('**/classroom-polish.css*',route=>route.abort());
 await fallback.route('**/app-mobile.css*',route=>route.abort());
 await fallback.route(url=>url.origin===new URL(base).origin&&url.pathname==='/firebase-auth.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:'/* isolated auth test */'}));
 await fallback.goto(base,{waitUntil:'domcontentloaded'});
 await fallback.waitForFunction(()=>window.classroomGetSyllabus()?.length>=5,{timeout:20000});
 const appearance=await fallback.evaluate(()=>{
   document.body.classList.remove('classroom-locked','auth-checking');
   document.getElementById('auth-gate')?.setAttribute('hidden','');
   window.classroomSetSection('home');
   const hero=document.querySelector('.classroom-hero');
   const ring=document.querySelector('.classroom-ring');
   return {gradient:getComputedStyle(hero).backgroundImage,ringWidth:ring.getBoundingClientRect().width,tools:document.querySelectorAll('.app-quick-item').length};
 });
 assert.match(appearance.gradient,/linear-gradient/,'Home hero must remain styled when external CSS fails');
 assert.ok(appearance.ringWidth>60,'Home progress ring must remain styled without external CSS');
 assert.equal(appearance.tools,4,'All four current quick-practice shortcuts must remain present');
 assert.ok(await fallback.evaluate(()=>!!document.querySelector('link[href*="app-mobile.css"]')),'App stylesheet must be referenced');
 await fallback.screenshot({path:path.join(shots,'home-css-fallback-'+device+'.png'),fullPage:true});
 await fallback.close();
 await context.close();
};

const checkRedesign=async(browser,device)=>{
 const context=await browser.newContext({viewport:device==='mobile'?{width:390,height:844}:{width:1365,height:768},serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(url=>url.origin===new URL(base).origin&&url.pathname==='/firebase-auth.js',r=>r.fulfill({status:200,contentType:'text/javascript',body:'/* isolated UI test */'}));
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.classroomGetSyllabus()?.length>=5,{timeout:20000});
 await page.evaluate(()=>{document.body.classList.remove('classroom-locked','auth-checking');const gate=document.getElementById('auth-gate');if(gate){gate.hidden=true;gate.style.display='none'};localStorage.setItem('frenchportal_v1_week4_day2_sentences_0','legacy response')});
 // Same unified page for the redesigned lessons and assessments.
 async function openDay(w,i){
  await page.evaluate(()=>window.classroomSetSection('weekoverview'));
  await page.locator('[data-app-week="'+w+'"]').first().click();
  await page.locator('[data-day="'+i+'"]').first().click();
 }
 await openDay(3,0);
 assert.match(await page.locator('#main').innerText(),/30-minute required study path/);
 await page.locator('[data-journey-open="learn"]').click();
 assert.match(await page.locator('#main').innerText(),/La formation des questions/);
 assert.equal(await page.locator('#daily-story').isVisible(),false);
 assert.equal(await page.locator('#journey-body-learn #daily-story').count(),0);
 await page.locator('[data-journey-open="listen"]').click();
 assert.match(await page.locator('#rd-english').innerText(),/Hello/);
 assert.equal(await page.locator('[data-story-slow]').count(),1);
 assert.equal(await page.locator('[data-story-repeat]').count(),1);
 assert.equal(await page.locator('[data-story-back]').count(),1);
 assert.ok(Number(await page.locator('#story-progress').getAttribute('max'))>1);
 await page.locator('[data-story-slow]').click();
 assert.equal(await page.locator('[data-story-slow]').getAttribute('aria-pressed'),'true');
 await page.locator('[data-story-slow]').click();

 assert.equal(await page.locator('#daily-story textarea, #daily-story input:not([type="checkbox"]):not([type="range"])').count(),0);
 await page.locator('[data-rd-english]').click();assert.equal(await page.locator('#rd-english').isVisible(),false);
 await page.locator('[data-rd-english]').click();assert.equal(await page.locator('#rd-english').isVisible(),true);
 assert.equal(await page.locator('[data-rd-transcript]').isDisabled(),true);
 assert.equal(await page.locator('#rd-transcript').innerText(),'');
 assert.equal(await page.locator('[data-rd-check]').first().isDisabled(),true);
 await page.locator('[data-rd-first]').check();
 await page.locator('[data-rd-check]').first().click();assert.match(await page.locator('#rd-feedback-0').innerText(),/maison/);
 await page.locator('[data-rd-check]').first().click();assert.equal(await page.locator('#rd-feedback-0').isVisible(),false);
 await page.locator('[data-rd-transcript]').click();
 assert.match(await page.locator('#rd-transcript').innerText(),/Bonjour/);
 await page.locator('[data-rd-transcript]').click();
 assert.equal(await page.locator('#rd-transcript').isVisible(),false);
 await openDay(3,1);
 await page.locator('[data-journey-open="speak"]').click();
 assert.equal(await page.locator('[data-answer="oral:0"]').isDisabled(),true);
 assert.equal(await page.locator('.wp-speaking-card:visible').count(),7);
 assert.equal(await page.locator('.wp-speaking-card').first().locator('[data-record-start]').isVisible(),true);
 assert.equal(await page.locator('.wp-speaking-card').first().locator('[data-record-stop]').isVisible(),false);
 assert.equal(await page.locator('.wp-speaking-card').first().locator('.daily-waveform').isVisible(),false);
 assert.equal(await page.locator('.wp-speaking-card').first().locator('.journey-timer').innerText(),'00:00');

 assert.equal(await page.locator('.wp-speaking-card').first().locator('.journey-hint').count(),1);
 await page.locator('[data-oral-done="0"]').check();
 assert.equal(await page.locator('[data-answer="oral:0"]').isDisabled(),false);
 await page.locator('[data-journey-open="practice"]').click();
 assert.equal(await page.locator('#stage-drills .wp-question:visible').count(),6);
 assert.equal(await page.locator('#response_drills_0').evaluate(el=>el.tagName),'INPUT');
 assert.equal(await page.locator('#response_sentences_0').evaluate(el=>el.tagName),'TEXTAREA');
 assert.equal(await page.locator('#stage-drills .wp-number').first().innerText(),'B1');
 assert.equal(await page.locator('#stage-drills .daily-tag').first().innerText(),'Required');
 assert.match(await page.locator('#stage-drills [data-daily-counter]').innerText(),/0 \/ 6 answered/);
 await page.locator('#response_drills_0').fill('prenons');
 assert.match(await page.locator('#stage-drills [data-daily-counter]').innerText(),/1 \/ 6 answered/);
 await page.locator('#response_drills_0').fill('incorrect');
 await page.locator('[data-validate="drills:0"]').click();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('frenchportal_v2_learning_week4_day2_drills_0')).outcome),'review');
 await page.locator('#response_drills_0').fill('prenons');
 await page.locator('[data-validate="drills:0"]').click();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('frenchportal_v2_learning_week4_day2_drills_0')).outcome),'match');


 assert.equal(await page.locator('#stage-sentences .wp-question:visible').count(),6);
 assert.equal(await page.locator('#stage-changes .wp-question:visible').count(),8);
 assert.equal(await page.locator('.wp-speaking-card:visible').count(),0);
 await page.locator('#response_sentences_0').fill('Je prends le métro.');
 await page.locator('[data-validate="sentences:0"]').click();
 assert.match(await page.locator('#validation_sentences_0').innerText(),/Saved for teacher review/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week4_day2_redesign_sentences_0')),'Je prends le métro.');
 await page.locator('#journey-body-practice [data-journey-next]').click();
 assert.equal(await page.locator('.wp-speaking-card:visible').count(),7);
 assert.equal(await page.locator('.journey-body:visible').count(),1);
 // Required listening gate: normal UI, seek protection, automatic unlock and persistence.
 async function checkWarmupAudio(){
  assert.equal(await page.locator('[data-journey-open="learn"]').isDisabled(),true);
  assert.equal(await page.locator('[data-journey-open="speak"]').isDisabled(),true);
  assert.equal(await page.locator('[data-journey-open="story"]').isDisabled(),true);
  assert.equal(await page.locator('#journey-body-listen #daily-story').count(),0);
  assert.equal(await page.locator('[data-journey-open="finish"]').isDisabled(),true);
  assert.equal(await page.locator('#journey-body-learn').innerHTML(),'');
  assert.equal(await page.locator('#journey-body-listen [data-journey-next]').count(),0);
  assert.equal(await page.evaluate(()=>journeyOpen('learn')),false);
  await page.evaluate(()=>{
   window.__nativeWarmupAudio=window.Audio;
   window.__nativeWarmupSpeak=window.speechSynthesis.speak;
   window.Audio=class {play(){setTimeout(()=>this.onended?.(),35);return Promise.resolve()}pause(){}};
   window.speechSynthesis.speak=function(u){setTimeout(()=>u.onend?.(),35)};
  });
  assert.equal(await page.locator('.warmup-gate .warmup-audio-card').evaluate(e=>e.open),false);
  assert.equal(await page.locator('#journey-body-listen .journey-current').count(),0);
  assert.equal(await page.locator('[data-warmup-video]').isVisible(),true);
  await page.locator('.warmup-audio-card summary').click();
  await page.locator('[data-warmup-audio]').click();
  await page.locator('#warmup-unlocked').waitFor();
  assert.equal(await page.locator('[data-journey-open="learn"]').isEnabled(),true);
  assert.equal(await page.locator('[data-journey-open="speak"]').isEnabled(),true);
  const v2=await page.evaluate(()=>!!day().exerciseV2);
  assert.equal(await page.locator(v2?'#journey-body-learn':'#journey-body-recall').isVisible(),true);
  assert.equal(await page.locator('[data-journey-open="story"]').isEnabled(),true);
  assert.equal(await page.locator('#journey-body-listen #daily-story').count(),0);
  assert.equal(await page.locator('#journey-body-story #daily-story').count(),1);
  assert.deepEqual(await page.locator('[data-journey-open]').evaluateAll(nodes=>nodes.map(n=>n.dataset.journeyOpen)),v2?['listen','learn','practice','speak','story','finish']:['listen','recall','learn','practice','speak','story','finish']);
  assert.match(await page.locator('.journey-title').innerText(),v2?/Today’s learning journey/:/30 minutes \+ full video/);
  await page.locator('[data-journey-open="story"]').click();
  if(v2){assert.equal(await page.locator('[data-v2-paragraph-model]').isDisabled(),true);assert.equal(await page.locator('[data-v2-paragraph-reference]').innerText(),'');await page.locator('[data-v2-paragraph-done]').check();await page.locator('[data-v2-paragraph-model]').click();assert.ok((await page.locator('[data-v2-paragraph-reference]').innerText()).length>100);}
  else {assert.equal(await page.locator('#rd-english').isVisible(),true);assert.equal(await page.locator('[data-rd-transcript]').isDisabled(),true);assert.equal(await page.locator('#rd-transcript').innerText(),'');}
  assert.equal(await page.locator('[data-journey-open="story"]').evaluate(n=>n.classList.contains('is-done')),false);

  await page.evaluate(()=>{window.Audio=window.__nativeWarmupAudio;window.speechSynthesis.speak=window.__nativeWarmupSpeak});
 }
 await openDay(3,3);
 assert.equal(await page.locator('#journey-body-listen').isVisible(),true);
 assert.equal(await page.locator('[data-journey-continue]').isDisabled(),true);
 await page.evaluate(()=>{window.classroomSetSection('story')});
 assert.equal(await page.locator('[data-journey-open="learn"]').isDisabled(),true);
 await checkWarmupAudio();
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v2_week4_day4_listeningWarmupComplete')),'classroom-audio');
 await openDay(3,3);
 assert.equal(await page.locator('[data-journey-open="learn"]').isEnabled(),true);
 await openDay(3,4);
 // The embedded player is mocked; exercise its actual callbacks without needing a network video.
 await page.evaluate(()=>{
  window.YT={Player:class{
   constructor(id,options){this.options=options;this.position=0;this.state=2;window.__warmupTestPlayer=this;setTimeout(()=>options.events.onReady({target:this}),0)}
   getCurrentTime(){return this.position}
   getDuration(){return 360}
   getPlaybackRate(){return 1}
   getPlayerState(){return this.state}
   pauseVideo(){this.state=2;this.options.events.onStateChange({target:this,data:2})}
   destroy(){this.destroyed=true}
  }};
 });
 await page.locator('[data-warmup-video]').click();
 await page.waitForFunction(()=>!!window.__warmupTestPlayer&&!!warmupRun.timer);
 assert.equal(await page.locator('[data-journey-open="learn"]').isDisabled(),true);
 await page.evaluate(()=>{
  clearInterval(warmupRun.timer);
  const p=window.__warmupTestPlayer;p.state=1;
  p.position=100;warmupRun.last={time:0,now:performance.now()-250};warmupVideoTick(p);
 });
 assert.equal(await page.evaluate(()=>warmupRun.seconds),0);
 assert.equal(await page.locator('[data-journey-open="learn"]').isDisabled(),true);
 // Simulate 70% of a 360-second video without sleeping through six minutes.
 await page.evaluate(()=>{
  const p=window.__warmupTestPlayer;
  function watch(start,end){for(let pos=start+.25;pos<=end;pos+=.25){p.position=pos;warmupRun.last={time:pos-.25,now:performance.now()-250};warmupVideoTick(p)}}
  watch(0,180);watch(0,180); // repeat: still only 50% of distinct content
 });
 assert.equal(await page.evaluate(()=>warmupRun.seconds),180);
 assert.equal(await page.locator('[data-journey-open="learn"]').isDisabled(),true);
 await page.evaluate(()=>{
  const p=window.__warmupTestPlayer;
  for(let pos=180.25;pos<=251.75;pos+=.25){p.position=pos;warmupRun.last={time:pos-.25,now:performance.now()-250};warmupVideoTick(p)}
 });
 assert.equal(await page.locator('[data-journey-open="learn"]').isDisabled(),true);
 await page.evaluate(()=>{const p=window.__warmupTestPlayer;p.position=252;warmupRun.last={time:251.75,now:performance.now()-250};warmupVideoTick(p)});
 await page.locator('#warmup-unlocked').waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v2_week4_day5_listeningWarmupComplete')),'video');
 assert.equal(await page.locator('[data-journey-open="learn"]').isEnabled(),true);
 assert.equal(await page.locator('#journey-body-listen').isVisible(),true);
 assert.equal(await page.evaluate(()=>warmupRun.player===window.__warmupTestPlayer&&!warmupRun.player.destroyed),true);
 assert.equal(await page.locator('#warmup-time').innerText(),'70% · 4:12 / 6:00');
 await page.evaluate(()=>{const p=warmupRun.player;for(let pos=252.25;pos<=360;pos+=.25){p.position=pos;warmupRun.last={time:pos-.25,now:performance.now()-250};warmupVideoTick(p)}p.state=0;warmupVideoTick(p,true)});
 assert.equal(await page.locator('#warmup-time').innerText(),'100% · 6:00 / 6:00');
 assert.equal(await page.locator('#journey-body-listen').isVisible(),true);
 await page.locator('#journey-body-listen [data-journey-next]').click();
 assert.equal(await page.locator('#journey-body-recall').isVisible(),true);
 await openDay(3,4);
 await page.locator('[data-journey-open="listen"]').click();
 assert.equal(await page.locator('#journey-body-listen a[href*="youtube.com"]').count(),0);
 assert.equal(await page.locator('[data-warmup-video]').isVisible(),true);
 await page.locator('[data-warmup-video]').click();
 await page.waitForFunction(()=>!!warmupRun.player&&!!warmupRun.timer);
 assert.equal(await page.locator('#warmup-time').innerText(),'100% · 6:00 / 6:00');
 assert.equal(await page.locator('[data-journey-open="learn"]').isEnabled(),true);

 await openDay(3,6);
 assert.match(await page.locator('#main').innerText(),/50 marks/);
 assert.equal(await page.locator('[data-answer]').count(),0);
 assert.doesNotMatch(await page.locator('#main').innerText(),/Nous mettons le cahier sur la table\./);
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week4_day2_sentences_0')),'legacy response');
 await page.evaluate(()=>{localStorage.setItem('frenchportal_v1_week5_day2_sentences_0','legacy week5');localStorage.setItem('frenchportal_v2_week5_day2_score','14');localStorage.setItem('frenchportal_v1_week5_day2_redesign_changes_0','old D answer')});
 await page.evaluate(()=>{localStorage.setItem('frenchportal_v1_week5_day1_redesign_drills_methodology_v2_0','archived Day 29 answer');localStorage.setItem('frenchportal_v2_week5_day1_score_methodology_v4_32','25.5')});
 await openDay(4,0);
 await checkWarmupAudio();
 await page.locator('[data-journey-open="learn"]').click();
 assert.match(await page.locator('#main').innerText(),/À et DE/);
 assert.equal(await page.locator('#daily-story').isVisible(),false);
 await page.locator('[data-journey-open="practice"]').click();
 assert.equal(await page.locator('.wp-question:visible').count(),32);
 assert.equal(await page.locator('#response_drills_0').inputValue(),'');
 assert.equal(await page.locator('#answer_drills_0').isVisible(),false);
 await page.locator('#response_drills_0').fill('Je pars de la maison à sept heures et je vais au cinéma.');
 await page.locator('[data-validate="drills:0"]').click();
 assert.match(await page.locator('#validation_drills_0').innerText(),/Correct/);
 await page.locator('[data-v2-model="drills:0"]').click();
 assert.match(await page.locator('#answer_drills_0').innerText(),/Grammar rule:.*Partir de/s);
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week5_day1_redesign_drills_methodology_v2_0')),'archived Day 29 answer');
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week5_day1_redesign_drills_methodology_v5_d29_grammar32_0')),'Je pars de la maison à sept heures et je vais au cinéma.');
 assert.equal(await page.locator('.grammar-practice-review').getAttribute('open'),null);
 await page.locator('.grammar-practice-review summary').click();
 assert.equal(await page.locator('.grammar-practice-review tbody tr:visible').count(),10);
 await page.locator('[data-journey-open="finish"]').click();
 assert.match(await page.locator('#main').innerText(),/Previous workbook score: 25\.5 \/ 32/);
 assert.match(await page.locator('#ai-prompt-manual').inputValue(),/RULE TO CHECK:/);
 await openDay(4,1);
 await checkWarmupAudio();
 assert.match(await page.locator('#main').innerText(),/Pouvoir et vouloir/);
 assert.match(await page.locator('.journey-day-theme').innerText(),/Today’s theme: Leisure & social life/);
 await page.locator('[data-journey-open="speak"]').click();
 assert.equal(await page.locator('.wp-speaking-card:visible').count(),6);
 assert.equal(await page.locator('.wp-speaking-card .daily-tag').count(),0);
 assert.match(await page.locator('.daily-speaking-context').innerText(),/planning an outing/);
 assert.equal(await page.locator('[data-answer="oral:0"]').isDisabled(),true);
 assert.match(await page.locator('[data-answer="oral:0"]').innerText(),/Show answer/);
 assert.equal(await page.locator('#answer_oral_0').isVisible(),false);
 await page.locator('[data-oral-done="0"]').check();
 await page.locator('[data-answer="oral:0"]').click();
 assert.match(await page.locator('#answer_oral_0').innerText(),/^Model answer: Je veux aller au parc\./);
 assert.equal(await page.locator('#answer_oral_0').isVisible(),true);
 await page.locator('[data-journey-open="finish"]').click();
 assert.match(await page.locator('#ai-prompt-manual').inputValue(),/TOTAL WRITTEN SCORE: X \/ 32/);
 assert.match(await page.locator('#main').innerText(),/Previous workbook score: 14 \/ 28/);
 assert.equal(await page.locator('#daily-score').getAttribute('max'),'32');
 await page.locator('#daily-score').fill('28.5');
 await page.locator('[data-save-score]').click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v2_week5_day2_score_methodology_v4_32')),'28.5');
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v2_week5_day2_score')),'14');

 await page.locator('[data-journey-open="practice"]').click();
 assert.equal(await page.locator('#response_sentences_0').inputValue(),'');
 assert.equal(await page.locator('#stage-changes .wp-question:visible').count(),10);
 assert.equal(await page.locator('#response_changes_0').inputValue(),'');
 assert.match(await page.locator('#stage-changes').innerText(),/Questions and negatives/);
 assert.equal(await page.locator('.wp-question .daily-tag').count(),0);
 assert.equal(await page.locator('[data-v2-model="changes:0"]').innerText(),'Show answer');
 assert.equal(await page.locator('#answer_changes_0').isVisible(),false);
 await page.locator('[data-v2-model="changes:0"]').click();
 assert.equal(await page.locator('#answer_changes_0').isVisible(),true);
 await page.locator('#response_changes_0').fill('Est-ce que vous pouvez aider votre collègue ?');
 await page.locator('[data-validate="changes:0"]').click();
 assert.match(await page.locator('#validation_changes_0').innerText(),/Correct/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week5_day2_redesign_changes_0')),'old D answer');
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week5_day2_redesign_changes_methodology_v2_0')),'Est-ce que vous pouvez aider votre collègue ?');
 await page.locator('#response_sentences_0').fill('Nous pouvons parler au professeur.');
 await page.locator('[data-validate="sentences:0"]').click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week5_day2_sentences_0')),'legacy week5');
 assert.equal(await page.evaluate(()=>localStorage.getItem('frenchportal_v1_week5_day2_redesign_sentences_methodology_v2_0')),'Nous pouvons parler au professeur.');
 assert.equal(await page.locator('#stage-drills .wp-question:visible').count(),10);
 assert.equal(await page.locator('#stage-sentences .wp-question:visible').count(),10);
 assert.equal(await page.locator('#stage-connected-sentences .wp-question:visible').count(),2);
 assert.equal(await page.locator('#stage-drills .wp-number').last().innerText(),'A10');
 assert.equal(await page.locator('#stage-sentences .wp-number').last().innerText(),'B10');
 assert.equal(await page.locator('#stage-connected-sentences .wp-number').last().innerText(),'C2');
 assert.equal(await page.locator('#stage-sentences [data-daily-counter]').innerText(),'1 / 10 answered');
 assert.equal(await page.locator('#stage-connected-sentences [data-daily-counter]').innerText(),'0 / 2 answered');
 assert.equal(await page.locator('.wp-question:visible').count(),32);
 assert.equal(await page.getByRole('button',{name:'Focus mode',exact:true}).count(),0);
 await openDay(4,6);
 await page.locator('[data-journey-open="assessment-0"]').click();
 assert.equal(await page.locator('.journey-body:visible').count(),1);
 await page.locator('#journey-body-assessment-0 [data-journey-next]').click();
 assert.equal(await page.locator('#journey-body-assessment-1').isVisible(),true);
 await page.locator('[data-journey-open="finish"]').click();
 assert.match(await page.locator('#main').innerText(),/Week 5 — Day 35 cumulative assessment/);
 assert.match(await page.locator('#ai-prompt-manual').inputValue(),/WRITTEN SUBTOTAL: X \/ 30/);
 assert.match(await page.locator('#ai-prompt-manual').inputValue(),/origin and the item received/);
 assert.equal(await page.locator('[data-answer]').count(),0);
 const width=await page.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(width.body<=width.viewport+3,'Redesigned lesson overflows '+JSON.stringify(width));
 assert.equal(errors.length,0,'Redesigned lesson JS errors: '+errors.join('; '));
 await page.screenshot({path:path.join(shots,'week4-assessment-'+device+'.png'),fullPage:true});
 await context.close();
 console.log('Week 4 '+device+' regression passed');
};


async function checkProfile(browser,device){
 const mobile=device==='mobile',context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1365,height:768},serviceWorkers:'block'}),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Isolated mock Firebase methods exercise the real UI without production writes.
 const authSource=fs.readFileSync(path.join(__dirname,'../firebase-auth.js'),'utf8').replace(/^import .*;\s*$/gm,'');
 const mock='const firebaseConfig={};const mockUser={uid:"profile-smoke",email:"student@example.org",displayName:"Camille",emailVerified:true};const mockAuth={currentUser:mockUser};const initializeApp=()=>({}),getAuth=()=>mockAuth,getFirestore=()=>({}),doc=(db,...parts)=>parts,collection=(db,...parts)=>parts,serverTimestamp=()=>0,getDoc=async ref=>({data:()=>ref[0]==="roles"?{role:"'+(mobile?'student':'teacher')+'"}:{}}),setDoc=async()=>{},getDocs=async()=>[],runTransaction=async(db,fn)=>fn({get:async()=>({exists:()=>false}),set:()=>{}}),onAuthStateChanged=(auth,fn)=>setTimeout(()=>fn(mockUser),0),updateProfile=async(u,p)=>Object.assign(u,p),updatePassword=async()=>{},reauthenticateWithCredential=async()=>{},EmailAuthProvider={credential:()=>({})},signOut=async()=>{},deleteDoc=async()=>{},deleteUser=async()=>{};';
 await page.route(url=>url.origin===new URL(base).origin&&url.pathname==='/firebase-auth.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:mock+'\n'+authSource}));
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!document.body.classList.contains('classroom-locked')&&!document.body.classList.contains('startup-lessons'));
 if(mobile&&!(await page.locator('#account-trigger').isVisible()))await page.locator('[data-mobile-action="profile"]').click();else await page.locator('#account-trigger').click();
 const modal=page.locator('#account-modal');await modal.waitFor({state:'visible'});
 assert.equal(await modal.locator('#account-close').isVisible(),true);
 assert.match(await modal.locator('.profile-hero').innerText(),/Camille/);
 assert.equal(await modal.locator('#teacher-open').count(),mobile?0:1);
 assert.equal(await modal.locator('#account-delete').isVisible(),false);
 await modal.locator('.profile-advanced summary').click();assert.equal(await modal.locator('#account-delete').isVisible(),true);
 await modal.locator('.profile-advanced summary').click();
 await modal.locator('#profile-name').fill('Camille Martin');await modal.locator('#profile-name-form button[type=submit]').click();
 await page.waitForFunction(()=>document.getElementById('account-status').textContent.includes('Name saved'));
 assert.equal(await modal.locator('#profile-display-name').innerText(),'Camille Martin');
 await modal.locator('.profile-details').first().locator('summary').click();assert.equal(await modal.locator('#profile-old-password').isVisible(),true);
 await modal.locator('.profile-details').first().locator('summary').click();
 const dims=await modal.locator('.account-sheet').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,height:el.getBoundingClientRect().height,viewport:innerHeight}));
 assert.ok(dims.scroll<=dims.width+1&&dims.height<=dims.viewport,'Account dialog fits viewport');
 await page.screenshot({path:path.join(shots,'profile-'+device+'.png'),fullPage:false});
 await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>document.body.classList.contains('account-open')),false);
 assert.equal(errors.length,0,'Profile errors: '+errors.join('; '));await context.close();
}

(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.CI?'chrome':undefined,args:['--no-sandbox']});
 try{await checkProfile(browser,'desktop');await checkProfile(browser,'mobile');await checkRedesign(browser,'desktop');await checkRedesign(browser,'mobile');await check(browser,'desktop');await check(browser,'mobile');console.log('Desktop and mobile teacher/student browser smoke tests passed');}
 finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
