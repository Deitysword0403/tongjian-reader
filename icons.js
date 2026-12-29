'use strict'
// 统一用细线图标，中文字体仍由阅读器掌管。
const paths={
 undo:'M9 4 3 10l6 6M4 10h10a7 7 0 0 1 7 7v2',
 send:'M5 9H3.5V21h17V9H19M12 15V2.5M7.5 7 12 2.5 16.5 7',
 lexicon:'M3 3h18v18H3zM12 6v1M6.8 10V7.5h10.4V10m-8 0h5.6L12 12.3v4.8q0 1-2.4.5M7 13.5h10',
 filter:'M3 5h18M6 12h12M9 19h6',
 copy:'M9 8h11v13H9zM5 16H4V3h11v1',
 list:'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10',
 search:'M17 10.5a6.7 6.7 0 1 1-13.4 0 6.7 6.7 0 1 1 13.4 0Zm-1.8 4.8 5.3 5.3',
 bookmark:'M5.7 3.5h12.6v17L12 16.4l-6.3 4.1z',
 sliders:'M3 5.3h4m4 0h10M3 12h10m4 0h4M3 18.7h4m4 0h10 M11 5.3a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-6 6.7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
 focus:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 shrink:'M9 4v5H4m11-5v5h5m0 6h-5v5M4 15h5v5',
 cover:'M6 3h13v18H6q-2 0-2-2V5q0-2 2-2Zm-2 14q0-2 2-2h13M8 3v12m3-8h5m-5 3h3',
 notes:'M4 4h16v13H10l-6 4V4Zm4 5h8m-8 4h5',
 paired:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 left:'M15.7 3.7 7.4 12l8.3 8.3',right:'M8.3 3.7 16.6 12l-8.3 8.3',
 back:'M6 5.5l7 6.5-7 6.5M18 5v14',forward:'M18 5.5 11 12l7 6.5M6 5v14',
 down:'m5 9 7 7 7-7',close:'M5.5 5.5l13 13m0-13-13 13',check:'m4 12 5 5L20 6',
 plus:'M12 4v16M4 12h16',minus:'M4 12h16',
 calendar:'M3 6h18v15H3ZM7 3v5m10-5v5M3 11h18M7 15h3m4 0h3',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
 sun:'M12 2v2m0 16v2m10-10h-2M4 12H2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
 moon:'M10 3a9 9 0 1 0 11 11A8 8 0 0 1 10 3Z'
}
function icon(name){
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg')
 const path=document.createElementNS(s.namespaceURI,'path')
 s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true')
 path.setAttribute('d',paths[name]);s.append(path);return s
}
for(const b of document.querySelectorAll('[data-icon]'))b.prepend(icon(b.dataset.icon))
