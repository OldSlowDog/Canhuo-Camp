import { startGame } from './core/Game.js';

/* Entry point. THREE is provided by vendor/three.r186.global.js
   (inlined before this bundle by tools/build.mjs). */

window.addEventListener('error', function(e){
  var el = document.getElementById('err');
  if(el){ el.style.display = 'block'; el.textContent = '出错了：' + (e.message || '未知错误'); }
});

startGame();
