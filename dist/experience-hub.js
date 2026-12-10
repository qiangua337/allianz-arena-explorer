import {walkingTourFromSearch} from './walk-tours.js';

// A mode chooser leaves the full viewport to the stadium after selection.
export function shouldOpenExperienceHub(search=''){
 const params=new URLSearchParams(search);
 return !['place','view','experience','room'].some(key=>params.has(key))&&!walkingTourFromSearch(params);
}
export function buildExperienceHub({onExplore,onGuidedTour,onPitchTour,onTraining,onMatch,onOnline,onEntrance,onOpen,onClose,onEnvironment,onQuality,getSettings}={}){
 const $=id=>document.getElementById(id),dialog=$('arena-hub');let previousState,opened=false;
 function sync(){const state=getSettings();$('hub-quality').value=state.quality;for(const button of dialog.querySelectorAll('[data-hub-time]'))button.setAttribute('aria-pressed',String((button.dataset.hubTime==='night')===state.night));}
 function open(){
  if(dialog.open)return;
  previousState=onOpen?.();
  $('hub-close-label').textContent=previousState?.returnLabel||'进入球场';
  opened=true;sync();document.body.classList.add('hub-open');dialog.showModal();
 }
 function finishClose(action){if(!opened||dialog.open)return;opened=false;document.body.classList.remove('hub-open');onClose?.(previousState,action);}
 function close(action){if(!dialog.open)return;dialog.close();finishClose(action);}
 dialog.addEventListener('close',()=>finishClose());
 $('hub-close').onclick=()=>close();
 const modes={explore:onExplore,guided:onGuidedTour,'guided-pitch':onPitchTour,training:onTraining,match:onMatch,online:onOnline,entrance:onEntrance};
 for(const button of dialog.querySelectorAll('[data-hub-mode]'))button.onclick=()=>{
  const action=button.dataset.hubMode;
  close(action);
  modes[action]?.();
 };
 for(const button of dialog.querySelectorAll('[data-hub-time]'))button.onclick=()=>{onEnvironment(button.dataset.hubTime==='night');sync();};
 $('hub-quality').onchange=()=>{onQuality($('hub-quality').value);sync();};
 return{open,close,get active(){return dialog.open;}};
}
