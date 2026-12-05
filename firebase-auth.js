import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, updateProfile, updatePassword, reauthenticateWithCredential, EmailAuthProvider, deleteUser } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, getDocs, collection, serverTimestamp, deleteDoc, runTransaction } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app);
const gate=document.getElementById('auth-gate'),form=document.getElementById('gate-form'),message=document.getElementById('gate-message');
const trigger=document.getElementById('account-trigger'),modal=document.getElementById('account-modal'),body=document.getElementById('account-body');
const STORAGE_USER='classroom_active_uid',BACKUP_PREFIX='classroom_backup_',LOCAL_GUEST='classroom_guest_backup';
const PREFIX=/^(?:frenchportal_v[12]_|french_foundations_v1_)/;
let user=null,role='student',cloudEnabled=false,writeTimer=null,session=0,students=[],listMessage='Loading students…';
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const friendly=e=>({'auth/invalid-credential':'Email or password is incorrect.','auth/invalid-email':'Enter a valid email address.','auth/too-many-requests':'Too many attempts. Try again later.','auth/operation-not-allowed':'Enable email/password in Firebase Console.','auth/unauthorized-domain':'Add github505050.github.io to Firebase authorized domains.','permission-denied':'Firestore permission denied. Check the published rules.'}[e?.code]||e?.message||'Something went wrong.');
const status=(s,success=false)=>{const e=document.getElementById('account-status');if(!e)return;e.classList.toggle('profile-success',success);e.textContent=s;if(success){e.classList.remove('profile-feedback-pop');void e.offsetWidth;e.classList.add('profile-feedback-pop')}};
function entries(){const e={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(PREFIX.test(k))e[k]=localStorage.getItem(k)}return e}
function clearEntries(){for(const k of Object.keys(entries()))localStorage.removeItem(k)}
function restoreEntries(e){clearEntries();for(const [k,v] of Object.entries(e||{}))if(PREFIX.test(k)&&typeof v==='string')localStorage.setItem(k,v)}
function migrateLocal(uid){const old=localStorage.getItem(STORAGE_USER);if(old===uid)return;
 if(old)localStorage.setItem(BACKUP_PREFIX+old,JSON.stringify(entries()));
 else if(!localStorage.getItem(LOCAL_GUEST))localStorage.setItem(LOCAL_GUEST,JSON.stringify(entries()));
 let backup={};try{backup=JSON.parse(localStorage.getItem(BACKUP_PREFIX+uid)||'{}')}catch{}
 restoreEntries(backup);localStorage.setItem(STORAGE_USER,uid);
}
function leaveLocal(){const old=localStorage.getItem(STORAGE_USER);if(old&&old!==deletingUid)localStorage.setItem(BACKUP_PREFIX+old,JSON.stringify(entries()));clearEntries();localStorage.removeItem(STORAGE_USER)}
function saveBackup(){if(user&&user.uid!==deletingUid)localStorage.setItem(BACKUP_PREFIX+user.uid,JSON.stringify(entries()))}
function purgeDeletedDeviceData(uid){if(localStorage.getItem(STORAGE_USER)===uid){clearEntries();localStorage.removeItem(STORAGE_USER)}for(const prefix of [BACKUP_PREFIX,'classroom_sync_base_','classroom_sync_conflicts_','classroom_avatar_','classroom_pending_profile_'])localStorage.removeItem(prefix+uid);for(const k of Object.keys(localStorage))if(k.startsWith('classroom_journey_ui_v1:'+uid+':'))localStorage.removeItem(k);profilesCache.delete(uid)}
const gateStatus=t=>{message.textContent=t};
const BLOCKED_EMAIL_DOMAINS=new Set(["mailinator.com","guerrillamail.com","guerrillamail.net","10minutemail.com","10minutemail.net","temp-mail.org","tempmail.com","tempmail.net","yopmail.com","yopmail.fr","trashmail.com","trashmail.net","dispostable.com","maildrop.cc","getnada.com","sharklasers.com","grr.la","throwawaymail.com","tempr.email","fakeinbox.com","mintemail.com","emailondeck.com","mailnesia.com","mohmal.com","spambog.com","inboxkitten.com","burnermail.io","dropmail.me","1secmail.com","1secmail.org","1secmail.net","1secmail.xyz","tmpmail.org","tmpmail.net","fakemail.net","fakemailgenerator.com","mytemp.email","mail.tm","mail.gw","tempmail.plus","temp-mail.io","emailfake.com","generator.email","mail7.io","tempail.com","tempmailo.com","moakt.com","minuteinbox.com","guerrillamail.info","mailcatch.com","mailpoof.com","tempmailaddress.com","temporary-mail.net","tmail.ws","mailforspam.com","spamgourmet.com","discard.email","fake-email.app","tempmail.dev","anonymmail.net","mail-temporaire.fr","yopmail.net","yopmail.org","nada.email","maildropbox.com"]);
function disposableEmail(email){const domain=String(email).toLowerCase().trim().split('@')[1]||'';return BLOCKED_EMAIL_DOMAINS.has(domain)}
let signupMode=false;const extra=document.getElementById('gate-signup-extra'),confirmWrap=document.getElementById('gate-confirm-wrap');
const profilesCache=new Map();
const forgot=document.getElementById('gate-forgot');forgot?.addEventListener('click',async()=>{const email=document.getElementById('gate-email').value.trim();if(!email)return gateStatus('Enter your email address first.');try{await sendPasswordResetEmail(auth,email);gateStatus('If an account exists for that email, password reset instructions have been sent.')}catch(e){gateStatus(friendly(e))}});
const toggle=document.getElementById('gate-signup-toggle'),submit=document.getElementById('gate-submit'),resend=document.getElementById('gate-verify-resend'),refresh=document.getElementById('gate-verify-refresh');
function signinUi(note=''){
 signupMode=false;extra.hidden=true;confirmWrap.hidden=true;submit.textContent='Sign in';toggle.textContent='Create a student account';
 if(resend)resend.hidden=true;if(refresh)refresh.hidden=true;toggle.hidden=false;gateStatus(note);
}
toggle.onclick=()=>{signupMode=!signupMode;extra.hidden=!signupMode;confirmWrap.hidden=!signupMode;submit.textContent=signupMode?'Create account':'Sign in';toggle.textContent=signupMode?'Already registered? Sign in':'Create a student account';gateStatus(signupMode?'Verify your email before signing in.':'')};
form.addEventListener('submit',async e=>{
 e.preventDefault();const email=document.getElementById('gate-email').value.trim(),password=document.getElementById('gate-password').value;
 submit.disabled=true;gateStatus(signupMode?'Creating your account…':'Signing in…');
 try{
  if(signupMode){
   const fullName=document.getElementById('gate-name').value.trim();const dob=document.getElementById('gate-dob').value;const same=document.getElementById('gate-confirm').value;
   if(fullName.length<2||fullName.length>70)throw Error('Enter your full name.');
   if(dob&&(!/^\d{4}-\d{2}-\d{2}$/.test(dob)||dob>new Date().toISOString().slice(0,10)||dob<'1900-01-01'))throw Error('Enter a valid date of birth.');
   if(password!==same)throw Error('Passwords do not match.');
   if(disposableEmail(email))throw Error('Please use a permanent personal or school email address.');
   if(password.length<8)throw Error('Use a password of at least 8 characters.');
   const result=await createUserWithEmailAndPassword(auth,email,password);
   try{await updateProfile(result.user,{displayName:fullName});localStorage.setItem('classroom_pending_profile_'+result.user.uid,JSON.stringify({fullName,dob}));await sendEmailVerification(result.user)}finally{await signOut(auth)}
   document.getElementById('gate-password').value='';
   signinUi('Verification email sent. Click the link in your inbox, then come back and sign in using your password.');
  }else{
   freshSignIn=true;
   const result=await signInWithEmailAndPassword(auth,email,password);
   await result.user.reload();
   await result.user.getIdToken(true);
   // Auth observer opens the classroom once Firebase confirms the session.
  }
 }catch(err){freshSignIn=false;gateStatus(friendly(err))}finally{submit.disabled=false}
});
if(resend)resend.hidden=true;if(refresh)refresh.hidden=true;

const profileIcons={camera:'<path d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',shield:'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6z"/><path d="m8 12 3 3 5-6"/>',cloud:'<path d="M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13-2 6 6 0 0 1 0 12h-3"/><path d="m8 17 3 3 5-6"/>',teacher:'<path d="m2 9 10-5 10 5-10 5zM6 11v6q6 4 12 0v-6M22 9v8"/>',logout:'<path d="M10 4H4v16h6m4-12 4 4-4 4m-6-4h10"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>',chevron:'<path d="m9 6 6 6-6 6"/>'};
function profileIcon(name){return '<svg class="profile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(profileIcons[name]||profileIcons.user)+'</svg>'}
function profileRow(icon,title,description,tone){return '<span class="profile-tile '+tone+'">'+profileIcon(icon)+'</span><span class="profile-row-copy"><strong>'+title+'</strong><small>'+description+'</small></span><span class="profile-chevron">'+profileIcon('chevron')+'</span>'}
let accountCloseTimer=0,accountPreviousFocus=null;
function show(){
 if(!user)return;clearTimeout(accountCloseTimer);accountPreviousFocus=document.activeElement;paint();status('');
 modal.hidden=false;modal.classList.remove('hidden','is-closing');document.body.classList.add('account-open');trigger.setAttribute('aria-expanded','true');
 modal.querySelector('.account-scroll').scrollTop=0;document.getElementById('account-close')?.focus({preventScroll:true})
}
function hide(){
 if(modal.hidden||modal.classList.contains('is-closing'))return;
 trigger.setAttribute('aria-expanded','false');modal.classList.add('is-closing');document.body.classList.remove('account-open');
 const finish=()=>{modal.hidden=true;modal.classList.add('hidden');modal.classList.remove('is-closing');body.querySelector('#profile-password-form')?.reset()};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)finish();else accountCloseTimer=setTimeout(finish,190);
 const target=accountPreviousFocus?.isConnected?accountPreviousFocus:trigger;target?.focus({preventScroll:true})
}
trigger?.addEventListener('click',show);document.getElementById('account-close')?.addEventListener('click',hide);
modal?.addEventListener('click',e=>{if(e.target===modal)hide()});
document.addEventListener('keydown',e=>{
 if(modal.hidden||modal.classList.contains('is-closing'))return;
 if(e.key==='Escape'){e.preventDefault();hide();return}
 if(e.key!=='Tab')return;
 const items=[...modal.querySelectorAll('button:not([disabled]),input:not([disabled]),summary,a[href]')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&el.tabIndex>=0);
 const first=items[0],last=items[items.length-1];if(!first)return;
 if(e.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){e.preventDefault();last.focus()}
 else if(!e.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){e.preventDefault();first.focus()}
});
function profileSuccess(message){status(message,true)}
function paint(){
 if(!user)return;
 const localPic=localStorage.getItem('classroom_avatar_'+user.uid)||user.photoURL||'';const pic=localPic?html(localPic):'',photo=pic?'<img src="'+pic+'" alt="Profile photo" class="profile-picture">':'<span class="profile-initial">'+html((user.displayName||user.email||'S')[0].toUpperCase())+'</span>';
 body.innerHTML=`<div class="profile-header profile-hero"><div class="profile-avatar">${photo}</div><h2 id="profile-display-name">${html(user.displayName||'My profile')}</h2><p class="account-email">${html(user.email)}</p><span class="account-role">${role==='teacher'?'Teacher':'Student'}</span><input id="profile-photo-file" class="profile-file" type="file" accept="image/jpeg,image/png,image/webp" tabindex="-1" aria-label="Choose profile photo"><button id="profile-photo-button" class="btn profile-photo-button" type="button">${profileIcon('camera')} Change photo</button><small class="profile-photo-hint">JPG, PNG or WebP · up to 3 MB</small></div>
 <section class="profile-section"><h3>Personal information</h3><form id="profile-name-form"><label for="profile-name">Display name</label><div class="profile-name-wrap">${profileIcon('user')}<input class="field" id="profile-name" maxlength="60" autocomplete="name" value="${html(user.displayName||'')}" placeholder="Your name"></div><button class="btn primary profile-save" type="submit">Save changes</button></form></section>
 <section class="profile-section profile-settings"><h3>Account settings</h3>
 <details class="profile-details"><summary class="profile-setting-row">${profileRow('shield','Change password','Manage your account security','purple')}</summary><form id="profile-password-form"><label for="profile-old-password">Current password</label><input class="field" id="profile-old-password" type="password" autocomplete="current-password" required><label for="profile-new-password">New password</label><input class="field" id="profile-new-password" type="password" autocomplete="new-password" minlength="8" required><button class="btn primary profile-save" type="submit">Change password</button></form></details>
 <div class="profile-setting-row profile-sync-row"><span class="profile-tile green">${profileIcon('cloud')}</span><span class="profile-row-copy"><strong>Progress synchronization</strong><small id="profile-sync-status" role="status">${html(syncMessage)}</small></span></div>
 ${role==='teacher'?'<button id="teacher-open" class="profile-setting-row" type="button">'+profileRow('teacher','Teacher dashboard','Manage students and assessments','blue')+'</button>':''}
 <button id="account-signout" class="profile-setting-row" type="button">${profileRow('logout','Sign out','Sign out of this device','red')}</button>
 <details class="profile-details profile-advanced"><summary class="profile-setting-row">${profileRow('settings','Advanced settings','Account recovery and deletion','slate')}</summary><div class="profile-advanced-body"><button class="btn" type="button" id="account-conflicts" hidden>Download recovered progress versions</button><p class="profile-hint">Deleting your account removes sign-in, profile and Firebase learning progress. Submitted tests and teacher assessment records are stored separately; contact your teacher about their retention or removal before deleting. Other devices and exported files are not erased automatically.</p><button id="account-delete" class="btn profile-danger" type="button">Delete my account</button></div></details></section>`;
 document.getElementById('profile-photo-button').onclick=()=>document.getElementById('profile-photo-file').click();
 document.getElementById('teacher-open')?.addEventListener('click',()=>{hide();window.classroomGoTeacher?.()});
 document.getElementById('account-signout').onclick=async()=>{try{saveBackup()}catch{}hide();await window.classroomDisablePhonePush?.();await signOut(auth)};
 document.getElementById('profile-name-form').onsubmit=async e=>{e.preventDefault();try{const name=document.getElementById('profile-name').value.trim();if(name.length<2||name.length>60)throw Error('Enter a name of 2–60 characters.');await updateProfile(auth.currentUser,{displayName:name});await setDoc(doc(db,'profiles',auth.currentUser.uid),{email:auth.currentUser.email||'',name:name,lastSeen:serverTimestamp()},{merge:true});const heading=document.getElementById('profile-display-name');if(heading)heading.textContent=name;profileSuccess('Name saved successfully.')}catch(e){status(friendly(e))}};
 document.getElementById('profile-photo-file').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>3_000_000||!['image/jpeg','image/png','image/webp'].includes(file.type))return status('Use a JPG, PNG, or WebP image under 3 MB.');try{const bitmap=await createImageBitmap(file);const canvas=document.createElement('canvas');canvas.width=160;canvas.height=160;const ctx=canvas.getContext('2d');const side=Math.min(bitmap.width,bitmap.height);ctx.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,160,160);bitmap.close?.();const data=canvas.toDataURL('image/jpeg',.78);await setDoc(doc(db,'profiles',user.uid),{email:user.email||'',avatar:data,lastSeen:serverTimestamp()},{merge:true});localStorage.setItem('classroom_avatar_'+user.uid,data);if(!modal.hidden&&!modal.classList.contains('is-closing')){const avatar=body.querySelector('.profile-avatar');if(avatar){const img=document.createElement('img');img.className='profile-picture';img.alt='Profile photo';img.src=data;avatar.replaceChildren(img)}profileSuccess('Photo saved to your account.')}}catch(err){status('Could not process this photo.')}};
 document.getElementById('profile-password-form').onsubmit=async e=>{e.preventDefault();const old=document.getElementById('profile-old-password').value,next=document.getElementById('profile-new-password').value;if(next.length<8)return status('Use at least 8 characters.');try{await reauthenticateWithCredential(auth.currentUser,EmailAuthProvider.credential(auth.currentUser.email,old));await updatePassword(auth.currentUser,next);e.target.reset();profileSuccess('Password changed successfully.')}catch(e){status(friendly(e))}};
 setupConflictDownload();
 document.getElementById('account-delete').onclick=async()=>{if(deletingUid)return;if(!confirm('Delete your sign-in, profile and Firebase learning progress permanently? Submitted tests and teacher assessment records are stored separately. Contact your teacher about these records before continuing.'))return;const pw=prompt('Enter your current password to confirm deletion:');if(!pw)return;const u=auth.currentUser;if(!u)return;const button=document.getElementById('account-delete');button.disabled=true;let deleted=false;try{await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,pw));deletingUid=u.uid;clearTimeout(writeTimer);cloudEnabled=false;syncAgain=false;const deadline=Date.now()+10000;while(syncBusy&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));if(syncBusy)throw Error('Progress is still syncing. Try again when synchronization finishes.');if(auth.currentUser?.uid!==u.uid)throw Error('Your account changed. Sign in again.');await Promise.all([deleteDoc(doc(db,'progress',u.uid)),deleteDoc(doc(db,'profiles',u.uid))]);await window.classroomDisablePhonePush?.();await deleteUser(u);deleted=true;purgeDeletedDeviceData(u.uid);hide()}catch(e){status((deleted?'Account removed; device cleanup incomplete: ':'Account deletion could not finish. Some records may already be removed: ')+friendly(e))}finally{deletingUid=null;button.disabled=false;if(!deleted&&auth.currentUser?.uid===u.uid){cloudEnabled=true;syncStatus('Account deletion incomplete — contact your teacher before syncing again.')}}};
}

let syncMessage='Checking progress…',syncBusy=false,syncAgain=false,deletingUid=null;
function syncStatus(message){syncMessage=message;const indicator=document.getElementById('profile-sync-status');if(indicator)indicator.textContent=message;trigger.title=message;document.querySelectorAll('[data-cloud-status]').forEach(x=>x.textContent=message);const b=document.getElementById('account-conflicts');if(b)b.hidden=!user||!localStorage.getItem('classroom_sync_conflicts_'+user.uid)}
function safeJson(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
function snapshotData(value){const out={};for(const [key,val] of Object.entries(value||{}))if(PREFIX.test(key)&&typeof val==='string')out[key]=val;return out}
function setupConflictDownload(){const b=document.getElementById('account-conflicts');if(!b)return;b.hidden=!user||!localStorage.getItem('classroom_sync_conflicts_'+user.uid);b.onclick=()=>{if(!user)return;const raw=localStorage.getItem('classroom_sync_conflicts_'+user.uid);if(!raw)return;const u=URL.createObjectURL(new Blob([raw],{type:'application/json'})),link=document.createElement('a');link.href=u;link.download='french-progress-recovered-versions.json';link.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}}
async function syncNow(){
 if(user?.uid===deletingUid)return;
 if(!user||!navigator.onLine){syncStatus('Offline — saved on this device');return}
 if(syncBusy){syncAgain=true;return}syncBusy=true;syncAgain=false;const id=user.uid,local=entries(),baseKey='classroom_sync_base_'+id,base=safeJson(baseKey,null);syncStatus('Saving progress…');
 try{
  const ref=doc(db,'progress',id);
  const result=await runTransaction(db,async tx=>{const snap=await tx.get(ref),remote=snapshotData(snap.exists()?snap.data().entries:{}),result=window.classroomLearning.mergeProgress(base,local,remote);if(JSON.stringify(remote)!==JSON.stringify(result.merged)||!snap.exists())tx.set(ref,{entries:result.merged,updatedAt:serverTimestamp()});return result});
  if(user?.uid!==id||localStorage.getItem(STORAGE_USER)!==id)return;
  if(Object.keys(result.conflicts).length){const k='classroom_sync_conflicts_'+id;localStorage.setItem(k,JSON.stringify([...safeJson(k,[]),{date:new Date().toISOString(),records:result.conflicts}]))}
  localStorage.setItem(baseKey,JSON.stringify(result.merged));
  const current=entries();let changed=false;
  for(const key of new Set([...Object.keys(local),...Object.keys(result.merged)])){
   if(current[key]!==local[key]){syncAgain=true;continue}
   const val=result.merged[key];if(val===current[key])continue;changed=true;if(val===undefined)localStorage.removeItem(key);else localStorage.setItem(key,val)
  }
  saveBackup();cloudEnabled=true;syncStatus(Object.keys(result.conflicts).length?'Synced — overlapping versions saved in My account':(window.classroomLearning.progressSize(result.merged)>700000?'All progress synced — storage nearing capacity; ask your teacher to review':'All progress synced'));
  if(changed&&!document.activeElement?.matches('input,textarea,[contenteditable=true]'))window.classroomRefresh?.();
 }catch(e){console.warn('Progress sync unavailable',e);syncStatus('Sync unavailable — saved on this device')}
 finally{syncBusy=false;if(syncAgain&&user?.uid===id){syncAgain=false;schedule()}else if(user&&user.uid!==id){schedule()}}
}
async function loadCloud(){cloudEnabled=true;await syncNow()}
function schedule(){if(!user||user.uid===deletingUid)return;try{saveBackup()}catch{}clearTimeout(writeTimer);if(!navigator.onLine){syncStatus('Offline — saved on this device');return}if(!cloudEnabled){syncStatus('Saved on this device — connecting');return}syncStatus('Saving progress…');const uid=user.uid;writeTimer=setTimeout(()=>{if(user?.uid===uid)syncNow()},1400)}
window.classroomCloud={schedule,status:()=>syncMessage};
window.addEventListener('online',()=>{if(user){cloudEnabled=true;schedule()}});
window.addEventListener('offline',()=>{if(user)syncStatus('Offline — saved on this device')});
window.classroomTeacherDashboard=()=>window.classroomTeacherPortal?.render()||'<section class="panel">Teacher workspace loading…</section>';
let teacherLoadSeq=0;
window.classroomLoadStudents=async()=>{
 if(role!=='teacher'||!user)return;
 const uid=user.uid,seq=++teacherLoadSeq;
 window.classroomTeacherPortal?.setStatus('Refreshing student records…');
 try{
  const [profiles,progress]=await Promise.all([getDocs(collection(db,'profiles')),getDocs(collection(db,'progress'))]);
  if(role!=='teacher'||user?.uid!==uid||seq!==teacherLoadSeq)return;
  const map=new Map();
  profiles.forEach(x=>{
   if(x.id===uid)return;
   const data=x.data()||{};
   map.set(x.id,{uid:x.id,email:data.email||'',name:data.name||'',profile:data,entries:{},updatedAt:null});
  });
  progress.forEach(x=>{
   if(x.id===uid)return;
   const data=x.data()||{};
   const row=map.get(x.id)||{uid:x.id,email:'',name:'',profile:{},entries:{},updatedAt:null};
   row.entries=data.entries||{};
   row.updatedAt=data.updatedAt||null;
   map.set(x.id,row);
  });
  try{const permissions=await getDocs(collection(db,'roles'));permissions.forEach(x=>{if(x.data()?.role==='teacher')map.delete(x.id)})}catch(e){console.warn('Teacher role listing unavailable:',e)}
  if(role!=='teacher'||user?.uid!==uid||seq!==teacherLoadSeq)return;
  students=[...map.values()];
  window.classroomTeacherPortal?.setData(students);
 }catch(e){
  if(role==='teacher'&&user?.uid===uid&&seq===teacherLoadSeq)window.classroomTeacherPortal?.setStatus('Could not load student records: '+friendly(e));
 }
};
window.classroomGoTeacher=()=>{
 if(role!=='teacher')return;
 window.classroomSetSection?.('teacher');
 window.classroomLoadStudents?.();
};

let first=true;let freshSignIn=false;let authBusy=false;let pendingAuthUser=undefined;
async function handleAuthState(u){
 if(authBusy){pendingAuthUser=u;return}
 authBusy=true;
 try{
  clearTimeout(writeTimer);cloudEnabled=false;
  if(!u){
   if(!modal.hidden)hide();
   if(resend)resend.hidden=true;if(refresh)refresh.hidden=true;toggle.hidden=false;
   if(user||localStorage.getItem(STORAGE_USER))leaveLocal();
   user=null;role='student';teacherLoadSeq++;students=[];window.classroomTeacherPortal?.clear();window.classroomSetTeacherRole?.(false);
   document.body.classList.add('classroom-locked');document.body.classList.remove('auth-checking');
   trigger.textContent='Account';gateStatus('Sign in or create your student account.');
   return;
  }
  // Avoid calling getIdToken(true) on every restored session: that may cause additional
  // authentication callbacks and keep the loading gate visible.
  let isTeacher=false;
  try{const r=await getDoc(doc(db,'roles',u.uid));isTeacher=r.data()?.role==='teacher'}
  catch(e){console.warn('Role lookup:',e)}
  if(!u.emailVerified&&!isTeacher){
   try{await u.reload()}catch(e){console.warn('Verification check:',e)}
   if(!u.emailVerified){
    document.body.classList.add('classroom-locked');document.body.classList.remove('auth-checking');
    await signOut(auth);
    signinUi('Your email is not verified. Open the verification link, then sign in again with your password.');
    return;
   }
  }
  if(resend)resend.hidden=true;if(refresh)refresh.hidden=true;toggle.hidden=false;
  if(user?.uid!==u.uid)migrateLocal(u.uid);
  user=u;role=isTeacher?'teacher':'student';
  window.classroomSetTeacherRole?.(isTeacher);
  // Show the app without waiting for Firestore progress synchronization.
  if(!modal.hidden)hide();
  document.body.classList.remove('auth-checking','classroom-locked');
  trigger.textContent='My account';
  if(freshSignIn){freshSignIn=false;window.classroomBonjour?.()}
  window.classroomRefresh?.();
  if(role==='teacher'&&first){first=false;window.classroomGoTeacher()}else first=false;
  gateStatus('');
  // Profile and progress sync are best-effort and must never hold up the dashboard.
  try{
   const pending=JSON.parse(localStorage.getItem('classroom_pending_profile_'+u.uid)||'null');
   const data={email:u.email||'',lastSeen:serverTimestamp()};
   if(pending){data.name=pending.fullName;if(pending.dob)data.dob=pending.dob}
   await setDoc(doc(db,'profiles',u.uid),data,{merge:true});
   if(pending)localStorage.removeItem('classroom_pending_profile_'+u.uid);
  }catch(err){console.warn('Profile not saved:',err)}
  try{await loadCloud(false)}catch(err){console.warn('Progress sync:',err);cloudEnabled=false}
 }catch(e){
  console.error('Authentication startup error:',e);
  document.body.classList.remove('auth-checking');
  if(!user)document.body.classList.add('classroom-locked');
  gateStatus('Unable to finish signing in. Please try again.');
 }finally{authBusy=false;if(pendingAuthUser!==undefined){const next=pendingAuthUser;pendingAuthUser=undefined;queueMicrotask(()=>handleAuthState(next))}}
}
onAuthStateChanged(auth,handleAuthState);
