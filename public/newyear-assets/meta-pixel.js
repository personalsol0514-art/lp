(function(w,d){
  if(!/^(www\.)?natural-fitness-gym\.jp$/.test(w.location.hostname)) return;
  var path=w.location.pathname.replace(/\/+$/,'');
  if(!['/newyear','/lp/newyear','/reserve','/thanks'].includes(path)) return;
  if(w.nfMetaPixelReady) return;
  var id='1398705862293589';
  if(!w.fbq){
    var n=w.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments);};
    if(!w._fbq)w._fbq=n;
    n.push=n;n.loaded=true;n.version='2.0';n.queue=[];
    var s=d.createElement('script');s.async=true;s.src='https://connect.facebook.net/en_US/fbevents.js';
    var t=d.getElementsByTagName('script')[0];t.parentNode.insertBefore(s,t);
  }
  w.fbq('set','autoConfig',false,id);
  w.fbq('init',id);
  w.fbq('trackSingle',id,'PageView');
  w.nfMetaPixelReady=true;
  w.dispatchEvent(new Event('nf-meta-ready'));
})(window,document);
