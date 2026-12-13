"use strict";
(() => {
    const root=document.documentElement;
    const viewport=window.visualViewport;
    function sync(){
        root.style.setProperty("--sophia-height", Math.round(window.innerHeight)+"px");
        root.dataset.displayMode=(matchMedia("(display-mode: standalone)").matches||navigator.standalone===true)?"standalone":"browser";
    }
    sync();
    window.addEventListener("resize",sync);
    window.addEventListener("orientationchange",sync);
    viewport?.addEventListener("resize",sync);
    matchMedia("(display-mode: standalone)").addEventListener("change",sync);
    if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js",{scope:"./"}).catch(error=>console.warn("Sophia service worker:",error));
})();
