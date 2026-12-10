(function (root) {
  "use strict";

  var pending = null;

  function open() {
    if (pending) return pending;
    pending = new Promise(function (resolve, reject) {
      if (!root.indexedDB) {
        reject(new Error("no indexedDB"));
        return;
      }
      var request = root.indexedDB.open("kvs-font-match", 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains("fonts")) db.createObjectStore("fonts", { keyPath: "id" });
        if (!db.objectStoreNames.contains("presets")) db.createObjectStore("presets", { keyPath: "id" });
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { pending = null; reject(request.error); };
    });
    return pending;
  }

  function done(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error("aborted")); };
    });
  }

  function all(store) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, "readonly");
        var request = tx.objectStore(store).getAll();
        request.onsuccess = function () { resolve(request.result || []); };
        request.onerror = function () { reject(request.error); };
      });
    });
  }

  function fontRecord(entry) {
    if (!entry || !entry.id || !entry.buffer || entry.source === "bundled") return null;
    return {
      id: entry.id,
      name: entry.name || entry.id,
      source: entry.source || "local",
      file: entry.file || "",
      googleId: entry.googleId || "",
      systemId: entry.systemId || "",
      subset: entry.subset || "",
      weight: entry.weight || 0,
      buffer: entry.buffer
    };
  }

  function putFont(entry) {
    var record = fontRecord(entry);
    if (!record) return Promise.resolve();
    return open().then(function (db) {
      var tx = db.transaction("fonts", "readwrite");
      tx.objectStore("fonts").put(record);
      return done(tx);
    });
  }

  function putPreset(preset) {
    return open().then(function (db) {
      var tx = db.transaction("presets", "readwrite");
      tx.objectStore("presets").put(preset);
      return done(tx);
    });
  }

  function deletePreset(id) {
    return open().then(function (db) {
      var tx = db.transaction("presets", "readwrite");
      tx.objectStore("presets").delete(id);
      return done(tx);
    });
  }

  function getMeta(key) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction("meta", "readonly").objectStore("meta").get(key);
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
      });
    });
  }

  function setMeta(key, value) {
    return open().then(function (db) {
      var tx = db.transaction("meta", "readwrite");
      tx.objectStore("meta").put(value, key);
      return done(tx);
    });
  }

  root.KVSStore = {
    fonts: function () { return all("fonts"); },
    presets: function () { return all("presets"); },
    putFont: putFont,
    putPreset: putPreset,
    deletePreset: deletePreset,
    getMeta: getMeta,
    setMeta: setMeta
  };
}(window));
