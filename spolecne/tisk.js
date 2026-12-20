/* Sdílené vykreslení tištěného jídelníčku (A4 na šířku): používá Historie, Nový jídelníček i Tisk jídelníčku. Vyžaduje data.js. */
(function(){
const css = `.sheet .pg{position:absolute;inset:var(--my,9mm) var(--mx,10mm);display:flex;gap:7mm}
.sheet .col{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}
.sheet .lc{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;gap:5mm;border-right:.3mm dashed #bbb;padding-right:7mm}
.sheet .rc{flex:1;min-width:0;height:100%;overflow:hidden}
.sheet .pz{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;justify-content:flex-start;gap:2.2mm;font-size:9pt}
.sheet .day{padding:.6mm 1mm}
.sheet .day.red{background:#ececec}
.sheet .dhead{display:flex;align-items:baseline;gap:2.5mm;margin-bottom:.3mm}
.sheet .dn{font-weight:bold;font-style:italic;font-size:1.1em;white-space:nowrap}
.sheet .day.red .dn,.sheet .day.red .soup b{color:#d00000}
.sheet .hl{font-style:normal;font-size:.7em;background:#d00000;color:#fff;padding:0 1mm;border-radius:.6mm;margin-left:1mm}
.sheet .soup{font-size:.95em}
.sheet .dish{display:flex;align-items:flex-start;gap:1.2mm;line-height:1.15;margin-top:.25mm}
.sheet .dish .t{flex:1}
.sheet .pr{white-space:nowrap}
.sheet .bx{display:inline-block;width:4.6mm;height:4.6mm;border:.45mm solid #000;background:#fff;flex:none;position:relative;top:.3mm}
.sheet .bx u{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:8pt;text-decoration:none;font-weight:bold;font-style:normal;color:#c8c8c8}
.sheet .dish .bx{margin-right:1.6mm;opacity:.5}
.sheet .bx.s{width:3.2mm;height:3.2mm}
.sheet .bx.big{width:6mm;height:6mm}
.sheet .cov{height:100%;display:flex;flex-direction:column;justify-content:flex-start;gap:3mm;position:relative;overflow:hidden}
.sheet .hd{width:100%;border-collapse:collapse;table-layout:fixed;font-family:Arial,sans-serif}.sheet .hd td{border:.4mm solid #000;padding:1.5mm 2mm;text-align:center;vertical-align:middle;font-size:3.6mm}.sheet .hd .hm{height:16mm;width:45%;font-weight:bold;font-size:7.4mm}.sheet .hd .hp{height:26mm;vertical-align:top;text-align:left}.sheet .hd .hn{vertical-align:top;text-align:left}
.sheet .brand{font:italic bold 31mm Georgia,serif;color:var(--ac);line-height:1;text-align:right}
.sheet .sub{font-size:5mm;letter-spacing:1mm;text-transform:uppercase;color:#555;text-align:right}
.sheet .art{position:absolute;right:0;top:0;width:34mm}
.sheet .mt{font-size:6.5mm;border-top:.5mm solid var(--ac);border-bottom:.5mm solid var(--ac);padding:2mm 0;text-align:right}.sheet .mt b{display:block;font-size:2.2em;line-height:1.1}
.sheet .mt b{color:var(--ac)}
.sheet .lc .scb{flex-direction:row;flex-wrap:wrap;gap:2mm 9mm}.sheet .sc{border:.5mm solid #000;padding:2.5mm}
.sheet .sct{font-weight:bold;font-size:4.6mm;margin-bottom:2mm}
.sheet .scb{display:flex;flex-direction:column;gap:2mm;font-size:5mm}
.sheet .scb span{display:flex;align-items:center;gap:2.5mm}
.sheet .form{display:flex;flex-wrap:wrap;gap:0 6mm}
.sheet .ln{width:100%;border-bottom:.35mm solid #000;height:10mm;font-size:3.2mm;color:#555;display:flex;align-items:flex-end}
.sheet .ln.half{width:calc(50% - 3mm)}
.sheet .art2{flex:1;min-height:0;position:relative;overflow:hidden}.sheet .art2 img{position:absolute;inset:0;margin:auto;height:100%;width:auto;max-width:100%}
.sheet .info{margin-top:auto;font-size:5.6mm;line-height:1.35}
.sheet .info .big{font-weight:bold;font-size:7mm;color:var(--ac)}
.sheet .info .tel{font-size:19.6mm;line-height:1.1;font-weight:bold}
.sheet .note{font-size:4.8mm;color:#555}
.sheet{width:297mm;height:210mm;background:#fff;position:relative;overflow:hidden;color:#000;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;--ac:#1f3a5f;line-height:normal}
.sheet *{box-sizing:border-box;margin:0;padding:0}
.sheet .day{display:block;flex:none;overflow:visible;min-height:auto;background:none;border:0;margin:0;padding:.6mm 1mm;box-shadow:none;border-radius:0}.sheet .day.red{background:#ececec}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

window.VER = [['1 – okraje 10 mm (originál)','10mm','9mm'],['2 – okraje 7 mm','7mm','7mm'],['3 – okraje 4 mm (doporučeno)','4mm','4mm'],['4 – okraje 3 mm','3mm','3mm'],['5 – okraje 1,5 mm (skoro ke kraji)','1.5mm','1.5mm']];
const wdz = ['Ne','Po','Út','St','Čt','Pá','So'];
function dayH(d){const dt=pd(d.date),wd=dt.getDay(),we=wd==0||wd==6,hol=holiday(d.date);
 let head=wdz[wd]+' '+dt.getDate()+'. '+(dt.getMonth()+1)+'.';const cls='day'+((we||hol)?' red':'');if(we||hol)head=head.toUpperCase();
 if(hol)head+=' <em class="hl">SVÁTEK</em>';
 if(d.closed)return`<div class="${cls}"><div class="dhead"><span class="dn">${head}</span><span class="soup">Zavřeno</span></div></div>`;
 const soup=d.soup?(typeof d.soup=='string'?d.soup:d.soup.n):'';
 let o=`<div class="${cls}"><div class="dhead"><span class="dn">${head}</span><span class="soup"><i class="bx s"></i> Polévka: <b>${esc(soup)}</b></span></div>`;
 d.items.forEach((it,k)=>{o+=`<div class="dish"><i class="bx"><u>${'ABCDEF'[k]||''}</u></i><span class="t">${esc(it.n)}</span><b class="pr">${it.p??''},-</b></div>`});return o+'</div>'}
const FORM='<div class="form"><div class="ln"><span>Jméno a příjmení</span></div><div class="ln"><span>Adresa (ulice, číslo, obec)</span></div><div class="ln"><span>Telefon</span></div></div>';
const SC='<div class="sc"><div class="sct">Polévky – zatrhněte jednu možnost:</div><div class="scb"><span><i class="bx big"></i> ANO, každý den</span><span><i class="bx big"></i> NE, žádné</span><span><i class="bx big"></i> Zatrhnu sám u dnů</span></div></div>';
function cover(ym){const [y,m]=ym.split('-').map(Number);
 return'<div class="cov"><table class="hd"><tr><td class="hm">'+MN[m-1].charAt(0).toUpperCase()+MN[m-1].slice(1)+' '+y+'</td><td class="hn" rowspan="2">JMÉNO, ADRESA ZÁKAZNÍKA:</td></tr><tr><td class="hp">TELEFON ZÁKAZNÍKA:</td></tr></table>'+
 '<div><div class="brand">Maestro</div><div class="sub">Restaurace &amp; pizzerie</div></div>'+
 '<div class="art2"><img src="'+IMG_CHEF+'"></div>'+
 '<div class="info"><div class="big">Rozvoz jídel denně!</div><div>Objednávky od 10.00 · rozvozy od 11.00</div><div class="tel">☎ 603 830 262</div><div>www.maestro-restaurant.cz · Nádražní 820, Štramberk</div><div class="note">Cena bez polévky je o 10 Kč nižší.</div></div></div>'}
window.sheets = function(days, ym, v){
 if(!days||!days.length) return '';
 const D=days.map(dayH), st='style="--mx:'+VER[v][1]+';--my:'+VER[v][2]+'"';
 const grid=[0,1,2].map(c=>'<div class="col">'+D.slice(c*8,(c+1)*8).join('')+'</div>').join('');
 return'<div class="sheet" '+st+'><div class="pg">'+grid+'</div></div><div class="sheet" '+st+'><div class="pg"><div class="lc"><div class="pz">'+D.slice(24).join('')+'</div>'+SC+'</div><div class="rc">'+cover(ym)+'</div></div></div>'};
window.fitAll = function(root){root.querySelectorAll('.sheet').forEach(sh=>{const zs=[...sh.querySelectorAll('.col,.pz')],cv=sh.querySelector('.cov');
 const ok=()=>zs.every(e=>e.scrollHeight<=e.clientHeight+1)&&(!cv||cv.scrollHeight<=cv.clientHeight+1);const set=k=>zs.forEach(e=>e.style.fontSize=(9*k)+'pt');
 let lo=.6,hi=2.6;for(let n=0;n<16;n++){const m=(lo+hi)/2;set(m);if(ok())lo=m;else hi=m}set(lo);sh.dataset.pt=(9*lo).toFixed(1)});{const shs=[...root.querySelectorAll('.sheet')];if(shs.length>1){const pt0=parseFloat(shs[0].dataset.pt);for(const sh of shs.slice(1)){const pz=sh.querySelector('.pz');if(!pz||!pt0)continue;const prev=pz.style.fontSize;pz.style.fontSize=pt0+'pt';if(pz.scrollHeight<=pz.clientHeight+1)sh.dataset.pt=pt0.toFixed(1);else pz.style.fontSize=prev}}}};
/* zobrazí html v zmenšeném náhledu: box = rám, inn = vnitřní prvek; vrací písma */
window.showPreview = function(box, inn, html){
 if(!html){inn.innerHTML='';box.style.height='60px';return null}
 inn.innerHTML=html;const w=297*3.7795;inn.style.width=w+'px';const k=Math.min(1,box.clientWidth/w);inn.style.transform='scale('+k+')';
 fitAll(inn);box.style.height=(inn.offsetHeight*k)+'px';return [...inn.querySelectorAll('.sheet')].map(s=>s.dataset.pt.replace('.',','))};
})();
