const labels={
 play:['赛前设置','选择对手、赛制与首发阵容。'],
 online:['好友联机','创建或加入房间，双方各自选择球队和首发。'],
 training:['球场训练','选择带球、传球或射门练习。'],
 tour:['球员入场','选择跟随球队入场，或在比赛日氛围中自由参观。']
};

export function setMatchPanel(panel){
 const dialog=document.getElementById('match-dialog');
 dialog.dataset.panel=panel;
 const [title,intro]=labels[panel];
 document.getElementById('match-dialog-title').textContent=title;
 document.getElementById('match-intro-copy').textContent=intro;
 for(const button of document.querySelectorAll('[data-match-tab]')){
  button.setAttribute('aria-selected',String(button.dataset.matchTab===panel));
 }
 dialog.scrollTop=0;
}
