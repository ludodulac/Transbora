const sw = new URL('./service-worker.js', import.meta.url);
if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(sw).catch(() => {
    // The existing browser app works even when standalone install is restricted.
  });
}
let prompt;
const buttons=()=>Array.from(document.querySelectorAll('[data-install-transbora]'));
const hide=()=>buttons().forEach(b=>b.hidden=true);
addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  prompt=event;
  buttons().forEach(b=>b.hidden=false);
});
addEventListener('appinstalled',()=>{prompt=null;hide();});
for(const button of buttons())button.addEventListener('click',async()=>{
  if(!prompt)return;
  const install=prompt;
  prompt=null;hide();
  try{await install.prompt();}catch{}
});
