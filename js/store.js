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
      var request = root.indexedDB.open("kvs-font-match", 2);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains("fonts")) db.createObjectStore("fonts", { keyPath: "id" });
        if (!db.objectStoreNames.contains("presets")) db.createObjectStore("presets", { keyPath: "id" });
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
        if (!db.objectStoreNames.contains("fontMeta")) db.createObjectStore("fontMeta", { keyPath: "id" });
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

  function metaFrom(value) {
    return {
      id: value.id,
      name: value.name || value.id,
      source: value.source || "local",
      file: value.file || "",
      googleId: value.googleId || "",
      systemId: value.systemId || "",
      subset: value.subset || "",
      weight: value.weight || 0
    };
  }

  function countStore(db, store) {
    return new Promise(function (resolve, reject) {
      var request = db.transaction(store, "readonly").objectStore(store).count();
      request.onsuccess = function () { resolve(request.result || 0); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function readMeta(db) {
    return new Promise(function (resolve, reject) {
      var request = db.transaction("fontMeta", "readonly").objectStore("fontMeta").getAll();
      request.onsuccess = function () { resolve(request.result || []); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function migrateMeta(db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(["fonts", "fontMeta"], "readwrite");
      var request = tx.objectStore("fonts").openCursor();
      request.onsuccess = function () {
        var cursor = request.result;
        if (!cursor) return;
        tx.objectStore("fontMeta").put(metaFrom(cursor.value));
        cursor.continue();
      };
      request.onerror = function () { reject(request.error); };
      done(tx).then(resolve, reject);
    });
  }

  function fontIndex() {
    return open().then(function (db) {
      return countStore(db, "fontMeta").then(function (metaCount) {
        return countStore(db, "fonts").then(function (fontCount) {
          if (metaCount === 0 && fontCount > 0) return migrateMeta(db).then(function () { return readMeta(db); });
          return readMeta(db);
        });
      });
    });
  }

  function getFont(id) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction("fonts", "readonly").objectStore("fonts").get(id);
        request.onsuccess = function () { resolve(request.result || null); };
        request.onerror = function () { reject(request.error); };
      });
    });
  }

  function putFont(entry) {
    var record = fontRecord(entry);
    if (!record) return Promise.resolve();
    return open().then(function (db) {
      var tx = db.transaction(["fonts", "fontMeta"], "readwrite");
      tx.objectStore("fonts").put(record);
      tx.objectStore("fontMeta").put(metaFrom(record));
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
    fonts: fontIndex,
    getFont: getFont,
    presets: function () { return all("presets"); },
    putFont: putFont,
    putPreset: putPreset,
    deletePreset: deletePreset,
    getMeta: getMeta,
    setMeta: setMeta
  };
}(window));
