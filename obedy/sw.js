// Minimální service worker – umožní nainstalovat aplikaci na plochu. Nic neukládá do mezipaměti.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
