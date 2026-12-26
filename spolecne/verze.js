/* Verze programu a datum nahrání vpravo nahoře na úvodní stránce (jen na webu).
   Datum: kdy GitHub Pages zveřejnil právě otevřenou stránku (document.lastModified).
   Číslo: kolik změn bylo na GitHubu v okamžiku zveřejnění, takže s každou změnou samo roste. */
(function(){
  var el=document.getElementById('verze');
  if(!el||!/\.github\.io$/.test(location.hostname))return;
  var d=new Date(document.lastModified);
  if(isNaN(d))return;
  var kdy=d.getDate()+'. '+(d.getMonth()+1)+'. '+d.getFullYear()+' '+d.getHours()+':'+('0'+d.getMinutes()).slice(-2);
  function ukaz(c){
    el.textContent='';
    if(c){var b=document.createElement('b');b.textContent='Verze '+c;el.appendChild(b)}
    el.appendChild(document.createTextNode('Nahráno '+kdy));
  }
  var klic='maestro-verze',iso=d.toISOString(),u=null;
  try{u=JSON.parse(localStorage.getItem(klic))}catch(e){}
  if(u&&u.kdy===iso&&u.cislo){ukaz(u.cislo);return}
  ukaz(0);
  fetch('https://api.github.com/repos/vidlak3-coder/maestro-program/commits?sha=main&per_page=1&until='+iso)
    .then(function(r){
      var m=/[?&]page=(\d+)[^>]*>; rel="last"/.exec(r.headers.get('Link')||'');
      if(!r.ok||!m)return;
      ukaz(+m[1]);
      try{localStorage.setItem(klic,JSON.stringify({kdy:iso,cislo:+m[1]}))}catch(e){}
    }).catch(function(){});
})();
