"use strict";

// One atomic snapshot, independent from Atlas and from release caches.
const sophiaStorage = (() => {
    let opening;
    function open() {
        if (!opening) opening = new Promise((resolve, reject) => {
            const request = indexedDB.open("sophia-learning", 1);
            request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error("請關閉其他 Sophia 視窗後重試。"));
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => { db.close(); opening = undefined; };
                resolve(db);
            };
        }).catch(error => { opening = undefined; throw error; });
        return opening;
    }
    async function transact(mode, operation) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction("snapshots", mode);
            const request = operation(tx.objectStore("snapshots"));
            tx.oncomplete = () => resolve(request.result);
            tx.onabort = () => reject(tx.error || new Error("資料交易已取消。"));
            tx.onerror = () => reject(tx.error);
        });
    }
    return {
        async read() { return (await transact("readonly", store => store.get("book"))) ?? null; },
        async write(book) {
            await transact("readwrite", store => store.put(book, "book"));
            return true;
        }
    };
})();
