"use strict";

function layoutID(entry) { return typeof entry === "string" ? entry : entry.id; }

function layoutSlot(id) {
    const index = state.layout.findIndex(entry => layoutID(entry) === id);
    if (index !== -1) return {items:state.layout,index,group:null};
    for (const entry of state.layout) {
        if (typeof entry === "string") continue;
        const index = entry.cards.indexOf(id);
        if (index !== -1) return {items:entry.cards,index,group:entry};
    }
    return null;
}

function layoutGroup(id) {
    return state.layout.find(entry => typeof entry !== "string" && entry.id === id);
}

function restoreLayout(layout) {
    const unused = new Set(state.cards.map(card => card.id));
    const collapsed = new Map(state.layout.filter(entry => typeof entry !== "string")
        .map(group => [group.id,group.collapsed]));
    const restored = [];
    for (const entry of layout) {
        if (typeof entry === "string") {
            if (unused.delete(entry)) restored.push(entry);
        } else {
            restored.push({...entry,cards:entry.cards.filter(id => unused.delete(id)),
                collapsed:collapsed.get(entry.id) ?? entry.collapsed});
        }
    }
    return [...unused,...restored];
}

function refreshLayout() {
    if (currentCard()) redrawDetail();
    else { remember(); render(); }
}

function updateLayout(change,message) {
    const previous = JSON.parse(JSON.stringify(state.layout));
    if (!change()) return;
    save();
    refreshLayout();
    if (message) toast(message,() => {
        state.layout = restoreLayout(previous);
        save();
        refreshLayout();
    });
}

function moveEntry(source,target,action) {
    if (source === target) return false;
    const from = layoutSlot(source);
    const to = layoutSlot(target);
    const group = layoutGroup(target);
    if (!from || !to) return false;
    const entry = from.items[from.index];
    const card = typeof entry === "string";
    if ((action === "merge" && (!card || group || to.group)) ||
        (action === "join" && (!card || !group)) ||
        (!card && to.group)) return false;
    if (action === "join" && from.group === group) return false;
    if (from.items === to.items && ((action === "before" && from.index === to.index - 1) ||
        (action === "after" && from.index === to.index + 1))) return false;
    from.items.splice(from.index,1);
    if (action === "join") {
        group.cards.push(entry);
        return true;
    }
    const destination = layoutSlot(target);
    if (action === "merge") {
        destination.items.splice(destination.index,1,{id:uniqueID(),name:"未命名群組",cards:[target,entry],collapsed:false});
    } else {
        destination.items.splice(destination.index + Number(action === "after"),0,entry);
    }
    return true;
}

function showGroupMenu(group) {
    const body = sheet(group.name);
    body.append(menuItem("重新命名",() => renameGroup(group)),
        menuItem("拆散群組",() => {
            closeSheet();
            updateLayout(() => {
                const slot = layoutSlot(group.id);
                if (!slot) return false;
                slot.items.splice(slot.index,1,...group.cards);
                return true;
            },"已拆散群組。");
        }));
}

function renameGroup(group) {
    const body = sheet("群組名稱");
    const [field,name] = input("input","名稱",group.name,"例如日常聊天");
    const apply = () => {
        const title = name.value.trim();
        if (!title) { toast("請輸入群組名稱。"); return; }
        closeSheet();
        updateLayout(() => {
            if (title === group.name) return false;
            group.name = title;
            return true;
        },"已更新群組名稱。");
    };
    name.maxLength = 60;
    name.addEventListener("keydown",event => { if (event.key === "Enter") apply(); });
    body.append(field,put(node("div","form-actions"),button("儲存","primary",apply)));
    name.focus();
    name.select();
}

function cardGroupMenu(card) {
    const body = sheet("整理句卡");
    body.append(menuItem("匯出此句卡",() => exportPhrases([card])));
    const belongs = layoutSlot(card.id)?.group;
    if (belongs) {
        body.append(menuItem("移出「" + belongs.name + "」",() => {
            closeSheet();
            updateLayout(() => moveEntry(card.id,belongs.id,"after"),"已移出群組。");
        }));
    }
    for (const group of state.layout.filter(entry => typeof entry !== "string" && entry !== belongs)) {
        body.append(menuItem("移到「" + group.name + "」",() => {
            closeSheet();
            updateLayout(() => moveEntry(card.id,group.id,"join"),"已移入群組。");
        }));
    }
    body.append(menuItem("建立新群組",() => {
        const form = sheet("建立群組");
        const [field,name] = input("input","名稱","","例如日常聊天");
        name.maxLength = 60;
        form.append(field,put(node("div","form-actions"),button("儲存","primary",() => {
            const title = name.value.trim();
            if (!title) { toast("請輸入群組名稱。"); return; }
            closeSheet();
            updateLayout(() => {
                const slot = layoutSlot(card.id);
                if (!slot) return false;
                const index = slot.group ? layoutSlot(slot.group.id).index + 1 : slot.index;
                slot.items.splice(slot.index,1);
                state.layout.splice(index,0,{id:uniqueID(),name:title,cards:[card.id],collapsed:false});
                return true;
            },"已建立群組。");
        })));
        name.focus();
    }));
}

function addListGestures(list) {
    let touch;
    let drag;
    let press;
    let dwell;
    let scrollFrame;
    let marker;
    let pending;
    let intent;

    function indicate(row,action,description) {
        if (marker !== row) {
            marker?.removeAttribute("data-drop");
            marker = row;
        }
        if (marker) marker.dataset.drop = action;
        drag.hint.textContent = description;
    }

    function locate() {
        const bounds = list.getBoundingClientRect();
        const x = Math.max(bounds.left + 1,Math.min(bounds.right - 1,drag.x));
        const y = Math.max(bounds.top + 1,Math.min(bounds.bottom - 1,drag.y));
        let row = document.elementFromPoint(x,y)?.closest("[data-drop-id]");
        let direction = "";
        if (!row || !list.contains(row)) {
            const rows = list.querySelectorAll(drag.group ? "[data-drop-id]:not([data-parent-id])" : "[data-drop-id]");
            if (rows.length) {
                const begin = rows[0].getBoundingClientRect().top;
                const end = rows[rows.length-1].getBoundingClientRect().bottom;
                if (y < begin) { row = rows[0]; direction = "before"; }
                else if (y >= end) { row = rows[rows.length-1]; direction = "after"; }
            }
        }
        if ((drag.group || direction) && row?.dataset.parentId) {
            row = list.querySelector('[data-drop-id="' + row.dataset.parentId + '"]');
            direction ||= "after";
        }
        const id = row?.dataset.dropId;
        if (!id || id === drag.id) {
            clearTimeout(dwell);
            pending = null;
            intent = null;
            indicate(null,"","移動句卡");
            return;
        }
        const rect = row.getBoundingClientRect();
        const position = (y - rect.top) / rect.height;
        const boundary = direction || (position < .5 ? "before" : "after");
        const middle = !direction && position >= .24 && position <= .76;
        const groupTarget = row.dataset.group === "true";
        const merge = !drag.group && !row.dataset.parentId && !groupTarget && middle;
        if (merge) {
            if (pending === id) return;
            clearTimeout(dwell);
            pending = id;
            intent = {id,action:boundary};
            indicate(row,boundary,"停一下可建立群組");
            dwell = setTimeout(() => {
                intent = {id,action:"merge"};
                indicate(row,"center","放開建立群組");
            },400);
        } else {
            clearTimeout(dwell);
            pending = null;
            const join = !drag.group && groupTarget && middle && layoutSlot(drag.id)?.group?.id !== id;
            intent = {id,action:join ? "join" : boundary};
            const tail = groupTarget && boundary === "after" && !join ?
                [...list.querySelectorAll('[data-parent-id="' + id + '"]')].at(-1) : null;
            indicate(tail || row,join ? "center" : boundary,join ? "放開加入群組" : "放開移到此處");
        }
    }

    function scrollNearEdge() {
        if (!drag) return;
        const rect = list.getBoundingClientRect();
        const near = 40;
        const speed = drag.y < rect.top + near ? -8 : drag.y > rect.bottom - near ? 8 : 0;
        if (speed) {
            const before = list.scrollTop;
            list.scrollTop += speed;
            if (list.scrollTop !== before) locate();
        }
        scrollFrame = requestAnimationFrame(scrollNearEdge);
    }

    function placeGhost() {
        const x = Math.max(12,Math.min(drag.x - 85,innerWidth - 195));
        const y = Math.max(10,drag.y - 82);
        drag.ghost.style.transform = "translate(" + x + "px," + y + "px)";
    }

    function startDrag(handle) {
        if (!touch || !handle.isConnected) return;
        const id = handle.dataset.dragId;
        const source = handle.closest("[data-drop-id]");
        const hint = node("small","","移動句卡");
        const ghost = put(node("div","drag-ghost"),node("span","",handle.dataset.dragLabel),hint);
        document.body.append(ghost);
        drag = {id,source,hint,ghost,x:touch.x,y:touch.y,group:source.dataset.group === "true"};
        list.classList.add("arranging");
        source.classList.add("drag-source");
        placeGhost();
        scrollFrame = requestAnimationFrame(scrollNearEdge);
    }

    function begin(event) {
        const v = event.touches[0];
        if (event.touches.length !== 1) { complete(event,true); return; }
        touch = {x:v.clientX,y:v.clientY};
        if (event.target.closest(".core-word-link") && state.coreWordMarks !== false) return;
        const handle = event.target.closest("[data-drag-id]");
        if (handle) press = setTimeout(() => startDrag(handle),330);
    }

    function move(event) {
        if (!touch) return;
        const v = event.touches[0];
        if (!v) return;
        if (!drag) {
            if (Math.hypot(v.clientX - touch.x,v.clientY - touch.y) > 9) clearTimeout(press);
            return;
        }
        if (event.cancelable) event.preventDefault();
        drag.x = v.clientX;
        drag.y = v.clientY;
        placeGhost();
        locate();
    }

    function complete(event,cancel = false) {
        clearTimeout(press);
        clearTimeout(dwell);
        cancelAnimationFrame(scrollFrame);
        if (drag) {
            if (event.cancelable) event.preventDefault();
            suppressClick = performance.now() + 380;
            const {id,source,ghost} = drag;
            const drop = intent;
            drag = null;
            intent = pending = null;
            marker?.removeAttribute("data-drop");
            marker = null;
            source.classList.remove("drag-source");
            ghost.remove();
            list.classList.remove("arranging");
            if (!cancel && drop) {
                const joined = drop.action === "join";
                const group = layoutSlot(id)?.group;
                const destination = layoutSlot(drop.id)?.group;
                const message = drop.action === "merge" ? "已建立群組，可從「⋯」命名。" :
                    joined ? "已移入群組。" : group && group !== destination ? "已移出群組。" : "已更新順序。";
                updateLayout(() => moveEntry(id,drop.id,drop.action),message);
            }
        } else if (!cancel && touch) {
            const v = event.changedTouches[0];
            if (v) changeBySwipe(v.clientX-touch.x,v.clientY-touch.y);
        }
        touch = null;
    }

    list.addEventListener("touchstart",begin,{passive:true});
    list.addEventListener("touchmove",move,{passive:false});
    list.addEventListener("touchend",event => complete(event),{passive:false});
    list.addEventListener("touchcancel",event => complete(event,true),{passive:true});
    list.addEventListener("contextmenu",event => {
        if (event.target.closest("[data-drag-id]")) event.preventDefault();
    });
}
