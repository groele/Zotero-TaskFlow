"use strict";
(() => {
  // src/backup/location.ts
  function ensure(condition, message = "Invalid backup data") {
    if (!condition) throw new Error(message);
  }
  var winPath = /^[a-z]:[\\/]/i;
  function compare(path) {
    const clean = path.replaceAll("\\", "/").replace(/\/+$/, "");
    return winPath.test(path) ? clean.toLowerCase() : clean;
  }
  var reserved = /^(?:nul|prn|aux|con|com\d|lpt\d)(?:\.|$)/i;
  function checkPart(name) {
    ensure(name && !/[\\/:*?"<>|\x00-\x1f]|[ .]$/.test(name) && !reserved.test(name), "Unsafe backup path");
  }
  function backupPaths(options) {
    const { plugin, host: { Zotero: z, IOUtils: io, PathUtils: path } } = options;
    const pref = (plugin === "TaskFlow" ? "extensions." : "extensions.zotero.") + plugin.toLowerCase() + ".backup.resolvedDefault";
    function local() {
      const home = path.localProfileDir && compare(path.localProfileDir) !== compare(z.Profile.dir) ? path.localProfileDir : path.parent(z.Profile.dir);
      return path.join(home, "Zotero Flow");
    }
    function defaultPath() {
      const pinned = z.Prefs?.get(pref, true);
      if (typeof pinned === "string" && pinned) return pinned;
      return z.isWin ? "D:\\Zotero Flow" : local();
    }
    function directory(root) {
      return path.join(root.trim() || defaultPath(), plugin);
    }
    async function direct(file, type2) {
      const stat = await io.stat(file);
      ensure(stat.type === type2, "Wrong backup entry type");
      const entry = await io.getFile(file);
      ensure(!entry.isSymlink(), "Backup links are not allowed");
      if (winPath.test(file)) {
        ensure(Number.isFinite(entry.fileSize) && entry.target === entry.path, "Redirected backup entry");
      }
      return stat;
    }
    async function inspectTree(dir) {
      const chain = [];
      let here = dir;
      while (here && here !== "/" && !/^[a-z]:[\\/]?$/i.test(here)) {
        ensure(chain.length < 100 && !chain.includes(here));
        chain.unshift(here);
        here = path.parent(here);
      }
      for (const part of chain) {
        if (await io.exists(part)) await direct(part, "directory");
        else {
          const parent = path.parent(part);
          if (parent && await io.exists(parent)) {
            const entries = await io.getChildren(parent);
            ensure(!entries.some((child) => compare(child) === compare(part)), "Broken link");
          }
          break;
        }
      }
    }
    async function resolve(root) {
      const pinned = z.Prefs?.get(pref, true);
      let dir = root.trim() || defaultPath();
      if (!root && !pinned && z.isWin && !await io.exists("D:\\")) dir = local();
      ensure(z.isWin ? winPath.test(dir) : /^\/[^/]/.test(dir), "Absolute local folder required");
      const parts = dir.slice(z.isWin ? 3 : 1).replace(/[\\/]+$/, "").split(/[\\/]/);
      parts.forEach(checkPart);
      ensure(!parts.some((p) => /^(?:windows|program files(?: \(x86\))?|storage|snapshots|p-[a-f0-9]{8,32}|(?:meta|bridge|ref|task|atlas|mind|journal|paper)flow)$/i.test(p)));
      const canonical = path.normalize(dir);
      for (const test of [dir, canonical]) {
        const dst = compare(test) + "/";
        for (const source of [z.DataDirectory.dir, z.Profile.dir, ...options.sources()]) {
          if (!source) continue;
          const src = compare(path.normalize(source)) + "/";
          ensure(!dst.startsWith(src) && !src.startsWith(dst), "Backup folder overlaps working data");
        }
        await inspectTree(test);
      }
      return canonical;
    }
    async function validateRoot(root) {
      const dir = await resolve(root);
      const target = directory(dir);
      await inspectTree(target);
      await io.makeDirectory(target, { createAncestors: true, ignoreExisting: true, permissions: 448 });
      await inspectTree(target);
      const probe = path.join(target, ".check-" + nonce());
      await io.makeDirectory(probe, { ignoreExisting: false, permissions: 448 });
      await io.remove(probe, { recursive: true });
      if (!root && !z.Prefs?.get(pref, true)) z.Prefs?.set(pref, dir, true);
      return dir;
    }
    const windowForCrypto = () => z.getMainWindow();
    function nonce() {
      const host = windowForCrypto();
      const bytes = host.crypto.getRandomValues(new host.Uint8Array(8));
      return hex(bytes);
    }
    function hex(bytes) {
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    async function digest(text) {
      const host = windowForCrypto();
      const bytes = new host.TextEncoder().encode(text);
      return { bytes: bytes.length, sha256: hex(new Uint8Array(await host.crypto.subtle.digest("SHA-256", bytes))) };
    }
    async function profile() {
      const key = [options.addonId, compare(z.Profile.dir), compare(z.DataDirectory.dir)].join("\n");
      return "p-" + (await digest(key)).sha256.slice(0, 32);
    }
    return { directory, resolve, validateRoot, direct, inspectTree, profile, digest, nonce };
  }

  // src/backup/snapshots.ts
  var legacyId = /^\d{8}T\d{6}Z-[a-f0-9]{16}$/;
  var flatId = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_(手动备份|自动备份|恢复前备份)(?:_[a-f0-9]{16})?$/;
  var labels = { manual: "手动备份", auto: "自动备份", "pre-restore": "恢复前备份" };
  function localName(createdAt, offset, kind) {
    const local = new Date(Date.parse(createdAt) + offset * 6e4);
    return local.toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-") + "_" + labels[kind];
  }
  var format = "zotero-flow-snapshot";
  var limit = 128 * 1024 * 1024;
  var own = (value, keys2) => Object.keys(value).length === keys2.length && keys2.every((key) => Object.hasOwn(value, key));
  function relatives(names) {
    ensure(names.length && names.length <= 1024);
    const seen = /* @__PURE__ */ new Set();
    for (const name of names) {
      ensure(/^(?:[a-z0-9_-]+\/){0,3}[a-z0-9_-]+\.json$/i.test(name));
      name.split("/").forEach(checkPart);
      ensure(!seen.has(name.toLowerCase()));
      seen.add(name.toLowerCase());
    }
  }
  function createBackup(options) {
    const { host: { IOUtils: io, PathUtils: path }, addonId, plugin, version: version2 } = options;
    const locations = backupPaths(options);
    const { directory, validateRoot, direct, inspectTree, digest } = locations;
    const join = (...names) => path.join(...names);
    const child = (dir, name, schema) => schema === 1 ? join(dir, "data", ...name.split("/")) : join(dir, name.replaceAll("/", "+"));
    const legacy = (base2, profile) => join(base2, "backups", profile, "snapshots");
    const locate = (base2, profile, id) => join(legacyId.test(id) ? legacy(base2, profile) : base2, id);
    const folders = async (root) => {
      const profile = await locations.profile();
      const snapshots = directory(await locations.resolve(root));
      await inspectTree(snapshots);
      return { snapshots, profile };
    };
    async function ids(base2, pattern) {
      await inspectTree(base2);
      if (!await io.exists(base2)) return [];
      const children = await io.getChildren(base2);
      return children.map((file) => path.filename(file)).filter((id) => pattern.test(id));
    }
    async function list(root) {
      const { snapshots, profile } = await folders(root);
      const rows = [];
      for (const id of await ids(snapshots, flatId)) {
        const m = await metadata(join(snapshots, id), profile, id).catch(() => void 0);
        if (m) rows.push({ id, time: m.createdAt });
      }
      for (const id of await ids(legacy(snapshots, profile), legacyId)) {
        const m = await metadata(locate(snapshots, profile, id), profile, id).catch(() => void 0);
        rows.push({ id, time: m?.createdAt ?? "" });
      }
      return rows.sort((a, b) => b.time.localeCompare(a.time) || b.id.localeCompare(a.id)).map((row) => row.id);
    }
    async function metadata(dir, profile, id) {
      ensure(typeof id === "string" && (legacyId.test(id) || flatId.test(id)));
      await inspectTree(dir);
      const meta = join(dir, "manifest.json");
      ensure((await direct(meta, "regular")).size <= 512 * 1024);
      const m = JSON.parse(await io.readUTF8(meta));
      ensure(own(m, [...legacyId.test(id) ? [] : ["utcOffset"], "format", "schema", "plugin", "addonId", "pluginVersion", "profile", "snapshot", "createdAt", "kind", "files"]));
      ensure(m.format === format && m.schema === (legacyId.test(id) ? 1 : 2) && m.plugin === plugin && m.addonId === addonId && m.profile === profile && m.snapshot === id && Array.isArray(m.files) && ["auto", "manual", "pre-restore"].includes(m.kind) && typeof m.pluginVersion === "string" && typeof m.createdAt === "string" && new Date(m.createdAt).toISOString() === m.createdAt);
      if (m.schema === 1) {
        ensure(m.createdAt.slice(0, 19).replace(/[-:]/g, "") === id.slice(0, 15));
      } else {
        const offset = m.utcOffset;
        ensure(typeof offset === "number" && Number.isInteger(offset) && Math.abs(offset) <= 840);
        ensure(id.replace(/_[a-f0-9]{16}$/, "") === localName(m.createdAt, offset, m.kind));
        ensure(m.files.every((f) => f.path.toLowerCase() !== "manifest.json"));
      }
      relatives(m.files.map((f) => f.path));
      let total = 0;
      for (const f of m.files) {
        ensure(own(f, ["path", "bytes", "sha256"]) && Number.isSafeInteger(f.bytes) && f.bytes > 0);
        ensure(typeof f.sha256 === "string" && /^[a-f0-9]{64}$/.test(f.sha256));
        total += f.bytes;
        ensure(total <= limit, "Backup too large");
      }
      return m;
    }
    async function inspect(dir, profile, id) {
      const m = await metadata(dir, profile, id);
      await inventory(dir, m);
      const data = {};
      for (const f of m.files) {
        const file = child(dir, f.path, m.schema);
        await inspectTree(path.parent(file));
        ensure((await direct(file, "regular")).size === f.bytes);
        const text = await io.readUTF8(file);
        const info = await digest(text);
        ensure(info.bytes === f.bytes && info.sha256 === f.sha256, "Backup checksum mismatch");
        JSON.parse(text);
        data[f.path] = text;
      }
      return { data, m };
    }
    async function read(root, id) {
      ensure(typeof id === "string" && (legacyId.test(id) || flatId.test(id)));
      const { snapshots, profile } = await folders(root);
      return (await inspect(locate(snapshots, profile, id), profile, id)).data;
    }
    async function inventory(dir, m) {
      const dirs = /* @__PURE__ */ new Set([dir]);
      const files = [join(dir, "manifest.json")];
      for (const f of m.files) {
        const name = child(dir, f.path, m.schema);
        files.push(name);
        let d = path.parent(name);
        while (d !== dir) {
          ensure(d && dirs.size < 4096 && d.length > dir.length);
          dirs.add(d);
          d = path.parent(d);
        }
      }
      const expected = /* @__PURE__ */ new Set([...files, ...dirs]);
      expected.delete(dir);
      for (const d of [...dirs].sort((a, b) => a.length - b.length)) {
        await direct(d, "directory");
        for (const item of await io.getChildren(d)) ensure(expected.delete(item));
      }
      ensure(expected.size === 0);
      return { dirs, files };
    }
    async function prune(dir, m) {
      const { dirs, files } = await inventory(dir, m);
      const current = await metadata(dir, m.profile, m.snapshot);
      ensure(current.kind === "auto" && JSON.stringify(current) === JSON.stringify(m));
      const retiring = join(path.parent(dir), ".retired-" + m.snapshot);
      await io.move(dir, retiring, { noOverwrite: true });
      const relocated = (p) => retiring + p.slice(dir.length);
      for (const file of files) await io.remove(relocated(file));
      for (const folder of [...dirs].sort((a, b) => b.length - a.length)) await io.remove(relocated(folder));
    }
    async function rotate(snapshots, profile, keep) {
      const valid = [];
      const existing = await ids(snapshots, flatId);
      if (existing.length <= keep) return;
      for (const id of existing) {
        const dir = join(snapshots, id);
        let parsed;
        try {
          parsed = await metadata(dir, profile, id);
        } catch {
          continue;
        }
        if (parsed.kind === "auto")
          valid.push({ dir, m: parsed });
      }
      valid.sort((a, b) => b.m.createdAt.localeCompare(a.m.createdAt));
      let verified = 0;
      for (const item of valid) {
        const checked = await inspect(item.dir, profile, item.m.snapshot).catch(() => void 0);
        if (checked?.m.kind === "auto" && ++verified > keep)
          await prune(item.dir, checked.m);
      }
    }
    async function write2(root, files, kind, keep) {
      ensure(Number.isInteger(keep) && keep >= 1 && keep <= 1e3);
      const names = Object.keys(files).sort();
      ensure(names.every((name) => name.toLowerCase() !== "manifest.json"));
      relatives(names);
      const signatures = [];
      let total = 0;
      for (const name of names) {
        ensure(typeof files[name] === "string");
        JSON.parse(files[name]);
        const info = await digest(files[name]);
        total += info.bytes;
        ensure(total <= limit);
        signatures.push({ path: name, ...info });
      }
      const effective = await validateRoot(root);
      const { snapshots, profile } = await folders(effective);
      await io.makeDirectory(snapshots, { createAncestors: true, ignoreExisting: true, permissions: 448 });
      await inspectTree(snapshots);
      if (kind === "auto") {
        let newest;
        for (const id2 of await ids(snapshots, flatId)) {
          const m = await metadata(join(snapshots, id2), profile, id2).catch(() => void 0);
          if (m && m.kind !== "pre-restore" && (!newest || newest.createdAt < m.createdAt)) newest = m;
        }
        if (newest && JSON.stringify(newest.files) === JSON.stringify(signatures)) {
          const dir2 = join(snapshots, newest.snapshot);
          const verified = await inspect(dir2, profile, newest.snapshot).catch(() => void 0);
          if (verified && JSON.stringify(verified.m.files) === JSON.stringify(signatures)) return dir2;
        }
      }
      const createdAt = (/* @__PURE__ */ new Date()).toISOString();
      const utcOffset = -new Date(createdAt).getTimezoneOffset();
      const label = localName(createdAt, utcOffset, kind);
      const id = await io.exists(join(snapshots, label)) ? label + "_" + locations.nonce() : label;
      const dir = join(snapshots, ".pending-" + locations.nonce());
      const dest = join(snapshots, id);
      const manifest = {
        format,
        schema: 2,
        utcOffset,
        plugin,
        addonId,
        pluginVersion: version2,
        profile,
        snapshot: id,
        createdAt,
        kind,
        files: signatures
      };
      await io.makeDirectory(dir, { ignoreExisting: false, permissions: 448 });
      for (const name of names) {
        const file = child(dir, name, 2);
        await io.makeDirectory(path.parent(file), { createAncestors: true, ignoreExisting: true, permissions: 448 });
        await io.writeUTF8(file, files[name], { mode: "create", flush: true });
      }
      await io.writeUTF8(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: "create", flush: true });
      await inspect(dir, profile, id);
      await io.move(dir, dest, { noOverwrite: true });
      await inspect(dest, profile, id);
      if (kind === "auto") await rotate(snapshots, profile, Math.max(2, keep));
      return dest;
    }
    let pending = Promise.resolve();
    function save(root, files, kind, keep) {
      const captured = { ...files };
      const result = pending.then(() => write2(root, captured, kind, keep));
      pending = result.then(() => {
      }, () => {
      });
      return result;
    }
    return { directory, validateRoot, list, read, save };
  }

  // docs/storage.schema.json
  var storage_schema_default = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Zotero TaskFlow local data",
    oneOf: [
      {
        $ref: "#/$defs/marker"
      },
      {
        $ref: "#/$defs/cache"
      },
      {
        $ref: "#/$defs/backup"
      }
    ],
    $defs: {
      text: {
        type: "string",
        minLength: 1,
        pattern: "\\S",
        not: {
          pattern: "\\u0000"
        }
      },
      milliseconds: {
        type: "integer",
        minimum: 0,
        maximum: 864e13
      },
      revision: {
        type: "integer",
        minimum: 0,
        maximum: 9007199254740990
      },
      date: {
        anyOf: [
          {
            const: ""
          },
          {
            type: "string",
            format: "date",
            pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
          }
        ]
      },
      marker: {
        type: "object",
        additionalProperties: false,
        required: [
          "schema",
          "file"
        ],
        properties: {
          schema: {
            const: 1
          },
          file: {
            type: "string",
            pattern: "^workspace-[a-z0-9-]+\\.sqlite$"
          }
        }
      },
      cache: {
        type: "object",
        additionalProperties: false,
        required: [
          "format",
          "schema",
          "database",
          "startedRevision",
          "taskId",
          "since",
          "through"
        ],
        properties: {
          format: {
            const: "taskflow-focus-cache"
          },
          schema: {
            const: 1
          },
          database: {
            type: "string",
            pattern: "^workspace-[a-z0-9-]+\\.sqlite$"
          },
          startedRevision: {
            $ref: "#/$defs/revision"
          },
          taskId: {
            anyOf: [
              {
                $ref: "#/$defs/text"
              },
              {
                type: "null"
              }
            ]
          },
          since: {
            $ref: "#/$defs/milliseconds"
          },
          through: {
            $ref: "#/$defs/milliseconds"
          }
        }
      },
      settings: {
        type: "object",
        additionalProperties: false,
        required: [
          "notes",
          "tags"
        ],
        properties: {
          notes: {
            type: "boolean"
          },
          tags: {
            type: "boolean"
          },
          windowed: {
            type: "boolean"
          }
        }
      },
      focus: {
        type: "object",
        additionalProperties: false,
        required: [
          "taskId",
          "since"
        ],
        properties: {
          taskId: {
            anyOf: [
              {
                $ref: "#/$defs/text"
              },
              {
                type: "null"
              }
            ]
          },
          since: {
            $ref: "#/$defs/milliseconds"
          },
          startedRevision: {
            $ref: "#/$defs/revision"
          }
        }
      },
      session: {
        type: "object",
        additionalProperties: false,
        required: [
          "taskId",
          "start",
          "end"
        ],
        properties: {
          taskId: {
            anyOf: [
              {
                $ref: "#/$defs/text"
              },
              {
                type: "null"
              }
            ]
          },
          start: {
            $ref: "#/$defs/milliseconds"
          },
          end: {
            $ref: "#/$defs/milliseconds"
          }
        }
      },
      project: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "name",
          "collections"
        ],
        properties: {
          id: {
            $ref: "#/$defs/text"
          },
          name: {
            $ref: "#/$defs/text"
          },
          collections: {
            type: "array",
            items: {
              $ref: "#/$defs/text"
            },
            uniqueItems: true
          },
          pendingCollections: {
            type: "array",
            items: {
              $ref: "#/$defs/text"
            },
            uniqueItems: true
          }
        }
      },
      paper: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "title",
          "author",
          "year"
        ],
        properties: {
          id: {
            $ref: "#/$defs/text"
          },
          title: {
            $ref: "#/$defs/text"
          },
          author: {
            type: "string"
          },
          year: {
            type: "string"
          },
          missing: {
            type: "boolean"
          }
        }
      },
      candidate: {
        type: "object",
        additionalProperties: false,
        required: [
          "projectId",
          "paperId",
          "fresh",
          "ignored"
        ],
        properties: {
          projectId: {
            $ref: "#/$defs/text"
          },
          paperId: {
            $ref: "#/$defs/text"
          },
          fresh: {
            type: "boolean"
          },
          ignored: {
            type: "boolean"
          }
        }
      },
      step: {
        type: "object",
        additionalProperties: false,
        required: [
          "title",
          "done"
        ],
        properties: {
          title: {
            $ref: "#/$defs/text"
          },
          done: {
            type: "boolean"
          }
        }
      },
      task: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "projectId",
          "title",
          "stage",
          "planned",
          "due",
          "createdAt",
          "elapsed",
          "important",
          "steps"
        ],
        properties: {
          id: {
            $ref: "#/$defs/text"
          },
          kind: {
            const: "todo"
          },
          projectId: {
            type: "string"
          },
          paperId: {
            $ref: "#/$defs/text"
          },
          title: {
            $ref: "#/$defs/text"
          },
          stage: {
            type: "string",
            enum: [
              "todo",
              "skim",
              "deep",
              "done"
            ]
          },
          planned: {
            $ref: "#/$defs/date"
          },
          due: {
            $ref: "#/$defs/date"
          },
          createdAt: {
            $ref: "#/$defs/milliseconds"
          },
          completedAt: {
            $ref: "#/$defs/milliseconds"
          },
          elapsed: {
            $ref: "#/$defs/milliseconds"
          },
          important: {
            type: "boolean"
          },
          profile: {
            type: "string",
            enum: [
              "general",
              "theory",
              "experiment",
              "review",
              "algorithm"
            ]
          },
          steps: {
            type: "array",
            items: {
              $ref: "#/$defs/step"
            }
          }
        },
        allOf: [
          {
            if: {
              properties: {
                stage: {
                  const: "done"
                }
              }
            },
            then: {
              required: [
                "completedAt"
              ]
            },
            else: {
              not: {
                required: [
                  "completedAt"
                ]
              }
            }
          },
          {
            if: {
              required: [
                "kind"
              ]
            },
            then: {
              properties: {
                stage: {
                  type: "string",
                  enum: [
                    "todo",
                    "done"
                  ]
                },
                projectId: {
                  const: ""
                },
                steps: {
                  maxItems: 0
                },
                profile: false,
                paperId: false
              }
            }
          }
        ]
      },
      result: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "paperId",
          "title",
          "kind",
          "createdAt"
        ],
        properties: {
          id: {
            $ref: "#/$defs/text"
          },
          paperId: {
            $ref: "#/$defs/text"
          },
          taskId: {
            $ref: "#/$defs/text"
          },
          title: {
            $ref: "#/$defs/text"
          },
          kind: {
            type: "string",
            enum: [
              "note",
              "annotation"
            ]
          },
          createdAt: {
            $ref: "#/$defs/milliseconds"
          }
        }
      },
      meta: {
        type: "object",
        additionalProperties: false,
        required: [
          "focus",
          "settings",
          "counts"
        ],
        properties: {
          focus: {
            anyOf: [
              {
                $ref: "#/$defs/focus"
              },
              {
                type: "null"
              }
            ]
          },
          freeElapsed: {
            $ref: "#/$defs/milliseconds"
          },
          settings: {
            $ref: "#/$defs/settings"
          },
          counts: {
            type: "array",
            minItems: 6,
            maxItems: 6,
            items: {
              $ref: "#/$defs/revision"
            }
          }
        }
      },
      state: {
        type: "object",
        additionalProperties: false,
        required: [
          "revision",
          "projects",
          "papers",
          "candidates",
          "tasks",
          "results",
          "focus",
          "sessions",
          "settings"
        ],
        properties: {
          revision: {
            $ref: "#/$defs/revision"
          },
          projects: {
            type: "array",
            items: {
              $ref: "#/$defs/project"
            }
          },
          papers: {
            type: "array",
            items: {
              $ref: "#/$defs/paper"
            }
          },
          candidates: {
            type: "array",
            items: {
              $ref: "#/$defs/candidate"
            }
          },
          tasks: {
            type: "array",
            items: {
              $ref: "#/$defs/task"
            }
          },
          results: {
            type: "array",
            items: {
              $ref: "#/$defs/result"
            }
          },
          focus: {
            anyOf: [
              {
                $ref: "#/$defs/focus"
              },
              {
                type: "null"
              }
            ]
          },
          sessions: {
            type: "array",
            items: {
              $ref: "#/$defs/session"
            }
          },
          freeElapsed: {
            $ref: "#/$defs/milliseconds"
          },
          settings: {
            $ref: "#/$defs/settings"
          }
        }
      },
      backup: {
        type: "object",
        additionalProperties: false,
        required: [
          "format",
          "schema",
          "savedAt",
          "state"
        ],
        properties: {
          format: {
            const: "taskflow-research"
          },
          schema: {
            const: 1
          },
          savedAt: {
            $ref: "#/$defs/milliseconds"
          },
          state: {
            $ref: "#/$defs/state"
          }
        }
      }
    }
  };

  // src/research/local-format.ts
  var storageSchema = 1;
  var workspaceName = /^workspace-[a-z0-9-]+\.sqlite$/;
  function fields(kind, value) {
    const rule = storage_schema_default.$defs[kind];
    if (!value || typeof value !== "object" || Array.isArray(value) || !rule.required.every((k) => Object.hasOwn(value, k)) || Object.keys(value).some((k) => !Object.hasOwn(rule.properties, k))) {
      throw Error("本地数据字段不符合规范 · " + kind);
    }
  }
  function validateSnapshot(s) {
    fields("state", s);
    fields("settings", s.settings);
    if (s.focus !== null) fields("focus", s.focus);
    for (const row of s.projects) fields("project", row);
    for (const row of s.papers) fields("paper", row);
    for (const row of s.candidates) fields("candidate", row);
    for (const row of s.tasks) {
      fields("task", row);
      for (const step of row.steps) fields("step", step);
    }
    for (const row of s.results) fields("result", row);
    for (const row of s.sessions) fields("session", row);
  }
  function focusCache(s, database, now) {
    const f = s.focus;
    if (!f?.startedRevision || now <= f.since) return;
    return {
      format: "taskflow-focus-cache",
      schema: storageSchema,
      database,
      startedRevision: f.startedRevision,
      taskId: f.taskId,
      since: f.since,
      through: now
    };
  }
  function recoveryTime(cache, s, database, now) {
    fields("cache", cache);
    const f = s.focus;
    if (!f?.startedRevision || cache.format !== "taskflow-focus-cache" || cache.schema !== storageSchema || cache.database !== database || cache.startedRevision !== f.startedRevision || cache.taskId !== f.taskId || cache.since !== f.since || !Number.isSafeInteger(cache.through) || cache.through <= f.since || cache.through > now) return;
    return cache.through;
  }

  // src/research/validation.ts
  function check(value, message = "工作台数据校验失败") {
    if (!value) throw new Error(message);
  }
  function assertText(value) {
    check(typeof value === "string" && value.trim().length > 0 && !value.includes("\0"), "名称或标识不能为空");
    return value.trim();
  }
  function assertDate(value) {
    if (value === "") return value;
    check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, "日期无效");
    return value;
  }
  function validTime(n) {
    return Number.isSafeInteger(n) && n >= 0 && n <= 864e13;
  }
  function keys(rows) {
    const ids = /* @__PURE__ */ new Set();
    for (const { id } of rows) {
      check(assertText(id) === id && !ids.has(id), "重复或无效的记录标识");
      ids.add(id);
    }
    return ids;
  }
  function assertState(s) {
    check(s && Number.isSafeInteger(s.revision) && s.revision >= 0 && s.revision < Number.MAX_SAFE_INTEGER);
    check([s.projects, s.tasks, s.results, s.papers, s.candidates, s.sessions].every(Array.isArray));
    check(typeof s.settings.notes === "boolean" && typeof s.settings.tags === "boolean");
    check(s.settings.windowed === void 0 || typeof s.settings.windowed === "boolean");
    const projectIds = keys(s.projects);
    const paperIds = keys(s.papers);
    keys(s.results);
    keys(s.tasks);
    const tasks = new Map(s.tasks.map((t) => [t.id, t]));
    for (const p of s.projects) {
      assertText(p.name);
      check(Array.isArray(p.collections) && p.collections.length === new Set(p.collections).size);
      p.collections.forEach(assertText);
      if (p.pendingCollections !== void 0) {
        const pending = p.pendingCollections;
        const linked2 = new Set(p.collections);
        check(
          Array.isArray(pending) && pending.length === new Set(pending).size && pending.every((id) => linked2.has(id)),
          "待扫描分类必须属于当前项目"
        );
      }
    }
    for (const p of s.papers) {
      assertText(p.title);
      check(typeof p.author === "string" && typeof p.year === "string");
      check(p.missing === void 0 || typeof p.missing === "boolean");
    }
    const pairs = /* @__PURE__ */ new Set();
    function reserve(projectId, paperId) {
      const pair = JSON.stringify([projectId, paperId]);
      check(paperIds.has(paperId) && !pairs.has(pair), "项目内文献重复或丢失");
      pairs.add(pair);
    }
    for (const c of s.candidates) {
      check(projectIds.has(c.projectId) && typeof c.fresh === "boolean" && typeof c.ignored === "boolean");
      reserve(c.projectId, c.paperId);
    }
    const elapsed = /* @__PURE__ */ new Map();
    let end = 0;
    for (const session of s.sessions) {
      check(session.start >= end, "专注记录时间重叠");
      end = session.end;
      check((session.taskId === null || tasks.has(session.taskId)) && validTime(session.start) && validTime(session.end) && session.end > session.start);
      elapsed.set(session.taskId, (elapsed.get(session.taskId) ?? 0) + session.end - session.start);
    }
    for (const task of s.tasks) {
      check(task.projectId === "" || projectIds.has(task.projectId), "项目不存在");
      if (task.paperId !== void 0) reserve(task.projectId, task.paperId);
      assertText(task.title);
      assertDate(task.planned);
      assertDate(task.due);
      check(["todo", "skim", "deep", "done"].includes(task.stage));
      check(task.profile === void 0 || ["general", "theory", "experiment", "review", "algorithm"].includes(task.profile));
      check(task.stage === "done" ? validTime(task.completedAt) : task.completedAt === void 0);
      check(validTime(task.createdAt) && typeof task.important === "boolean" && Array.isArray(task.steps));
      check(task.kind === void 0 || task.kind === "todo" && task.projectId === "" && task.paperId === void 0 && task.profile === void 0 && !task.steps.length && (task.stage === "todo" || task.stage === "done"));
      check(validTime(task.elapsed) && task.elapsed === (elapsed.get(task.id) ?? 0), "任务时长与专注记录不一致");
      for (const step of task.steps) {
        assertText(step.title);
        check(typeof step.done === "boolean");
      }
    }
    if (s.freeElapsed !== void 0) {
      check(validTime(s.freeElapsed) && s.freeElapsed <= (elapsed.get(null) ?? 0));
      let subtotal = 0;
      for (let i = s.sessions.length - 1; i >= 0 && subtotal < s.freeElapsed; i--) {
        const entry = s.sessions[i];
        if (entry.taskId === null) subtotal += entry.end - entry.start;
      }
      check(subtotal === s.freeElapsed, "自由专注时长与记录不一致");
    }
    if (s.focus !== null) {
      check(validTime(s.focus.since) && s.focus.since >= end);
      const revision = s.focus.startedRevision;
      if (revision !== void 0) check(Number.isSafeInteger(revision) && revision > 0 && revision <= s.revision);
      if (s.focus.taskId === null) check(s.freeElapsed !== void 0);
      else {
        const active = tasks.get(s.focus.taskId);
        check(active && (active.kind === "todo" ? active.stage === "todo" : ["skim", "deep"].includes(active.stage)));
      }
    }
    for (const r of s.results) {
      assertText(r.title);
      check(["annotation", "note"].includes(r.kind) && validTime(r.createdAt));
      check(paperIds.has(r.paperId) && (r.taskId === void 0 || tasks.get(r.taskId)?.paperId === r.paperId));
    }
  }

  // src/research/checklist.ts
  var checklist = {
    general: [
      ["明确研究问题", "Identify the research question"],
      ["梳理方法与证据", "Map the methods and evidence"],
      ["记录结论与局限", "Record conclusions and limitations"]
    ],
    theory: [
      ["列出假设与边界条件", "List assumptions and boundary conditions"],
      ["推导关键公式", "Derive the key equations"],
      ["核对极限情形", "Check limiting cases"],
      ["整理可检验的预测", "Collect testable predictions"]
    ],
    experiment: [
      ["记录样品与实验条件", "Record sample and experimental conditions"],
      ["提取测量参数", "Extract measurement parameters"],
      ["核对对照与误差", "Check controls and uncertainties"],
      ["记录可复现实验步骤", "Document steps for replication"]
    ],
    review: [
      ["界定综述问题", "Define the scope of the review"],
      ["归纳文献与证据", "Organize studies and evidence"],
      ["比较分歧", "Compare conflicting findings"],
      ["整理待验证问题", "Identify open questions"]
    ],
    algorithm: [
      ["整理输入与环境", "Record inputs and environment"],
      ["梳理算法步骤", "Outline the algorithm"],
      ["复现实验基线", "Reproduce the baseline"],
      ["核对指标与误差", "Verify metrics and errors"]
    ]
  };
  var translations = new Map(Object.values(checklist).flat());
  function defaultSteps(profile) {
    if (!Object.hasOwn(checklist, profile)) throw new Error("无效的研读模板");
    return checklist[profile].map(([title2]) => ({ title: title2, done: false }));
  }

  // src/research/task-changes.ts
  var messages = {
    focus: [
      "专注计时已在其他窗口变更。请核对当前计时后重试。",
      "Focus changed in another window. Check the current timer and try again."
    ],
    editor: [
      "任务已在其他窗口更新，草稿未保存。请复制需要的内容后重新打开任务。",
      "Task updated elsewhere. Your draft is still here. Copy your changes before reopening the task."
    ],
    project: [
      "项目已更改，草稿未保存。请复制需要的内容后重新打开项目。",
      "Project updated elsewhere. Your draft is still here. Copy your changes before reopening the project."
    ],
    action: [
      "任务阶段或计划日已变更。请确认最新任务后重试。",
      "The stage or plan date changed. Check the latest task and try again."
    ],
    step: [
      "精读清单已变更。请核对当前清单后重新勾选。",
      "The reading checklist changed. Check the current steps and try again."
    ]
  };
  function conflict(kind) {
    throw Object.assign(new Error(messages[kind][0]), { taskFlowConflict: kind });
  }
  function taskError(error, zh) {
    const kind = error?.taskFlowConflict;
    return kind && Object.hasOwn(messages, kind) ? messages[kind][zh ? 0 : 1] : String(error);
  }
  function verifyProject(project, expected) {
    if (!expected) return;
    if (project.name !== expected.name || project.collections.length !== expected.collections.length || project.collections.some((id, i) => id !== expected.collections[i])) conflict("project");
  }
  function taskAction(task, changes, drag = false) {
    const expected = drag || changes.planned !== void 0 ? { stage: task.stage, planned: task.planned } : { stage: task.stage };
    return { type: "edit", id: task.id, changes, expected };
  }
  function verifyTask(task, expected) {
    if (!expected) return;
    if ("task" in expected) {
      const previous = expected.task;
      const fields2 = [
        "id",
        "kind",
        "paperId",
        "projectId",
        "title",
        "planned",
        "due",
        "important",
        "stage",
        "completedAt",
        "profile"
      ];
      if (fields2.some((key) => previous[key] !== task[key]) || previous.steps.length !== task.steps.length || previous.steps.some((s, i) => s.title !== task.steps[i].title || s.done !== task.steps[i].done)) conflict("editor");
      return;
    }
    if (task.stage !== expected.stage || expected.planned !== void 0 && task.planned !== expected.planned) conflict("action");
  }
  function changeStep(task, command) {
    const step = task.steps[command.index];
    if (task.stage !== "deep" || task.profile !== command.profile || !Number.isSafeInteger(command.index) || !step || command.title !== step.title || typeof command.done !== "boolean") conflict("step");
    if (step.done === command.done) return task;
    const steps = task.steps.slice();
    steps[command.index] = { ...step, done: command.done };
    return { ...task, steps };
  }
  function focusAction(state, action) {
    const expected = { focus: state.focus && { ...state.focus }, freeElapsed: state.freeElapsed };
    return { ...action, expected };
  }
  function verifyFocus(state, command) {
    const expected = command.expected;
    if (!expected) return;
    const before = expected.focus, current = state.focus;
    const free = command.type === "endFree" || command.id === null;
    if (before?.taskId !== current?.taskId || before?.since !== current?.since || before?.startedRevision !== current?.startedRevision || free && expected.freeElapsed !== state.freeElapsed) conflict("focus");
  }

  // src/research/domain.ts
  function emptyState() {
    return {
      revision: 0,
      projects: [],
      papers: [],
      tasks: [],
      candidates: [],
      sessions: [],
      results: [],
      focus: null,
      settings: { notes: false, tags: false }
    };
  }
  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }
  function required(entry) {
    check(entry !== void 0, "记录已失效，请刷新后重试");
    return entry;
  }
  function finishFocus(state, at) {
    if (!state.focus) return;
    const { taskId, since } = state.focus;
    if (at > since) {
      state.sessions.push({ taskId, start: since, end: at });
      if (taskId === null) state.freeElapsed = (state.freeElapsed ?? 0) + at - since;
      else required(state.tasks.find((t) => t.id === taskId)).elapsed += at - since;
    }
    state.focus = null;
  }
  function editTask(state, command, now) {
    const task = required(state.tasks.find((t) => t.id === command.id));
    verifyTask(task, command.expected);
    const c = command.changes;
    if (c.title !== void 0) task.title = assertText(c.title);
    if (c.planned !== void 0) task.planned = assertDate(c.planned);
    if (c.due !== void 0) task.due = assertDate(c.due);
    if (c.important !== void 0) task.important = c.important;
    const changedProfile = c.profile !== void 0 && c.profile !== task.profile;
    if (c.profile !== void 0) task.profile = c.profile;
    if (c.stage !== void 0) {
      if (c.stage === "done") {
        if (state.focus?.taskId === task.id) finishFocus(state, now);
        task.completedAt ??= now;
      } else {
        check(task.kind === "todo" || c.stage !== "todo" || state.focus?.taskId !== task.id, "请先停止专注再改为待读");
        delete task.completedAt;
      }
      task.stage = c.stage;
    }
    if (c.steps !== void 0) {
      task.steps = c.steps.map((step) => ({ title: assertText(step.title), done: step.done }));
    } else if (task.stage === "deep" && !task.steps.length || changedProfile && task.steps.length) {
      task.profile ??= "general";
      task.steps = defaultSteps(task.profile);
    }
  }
  function transition(before, command, now) {
    if (command.type === "start" && before.focus?.taskId === command.id) return before;
    if (command.type === "stop" && before.focus?.taskId !== command.id) return before;
    if (command.type === "endFree" && before.freeElapsed === void 0) return before;
    if (command.type === "start" || command.type === "stop" || command.type === "endFree") verifyFocus(before, command);
    const state = { ...before };
    now = Math.max(now, before.focus?.since ?? 0, before.sessions.at(-1)?.end ?? 0);
    if (command.type === "start" || command.type === "stop" || command.type === "edit") {
      if (command.id !== null || before.focus?.taskId) {
        state.tasks = before.tasks.map((t) => t.id === command.id || t.id === before.focus?.taskId ? { ...t } : t);
      }
      state.sessions = before.sessions.slice();
    }
    let index;
    let papersChanged = false;
    const papers = () => index ??= new Map(before.papers.map((p) => [p.id, p]));
    const upsert = (p) => {
      const old = papers().get(p.id);
      if (old && old.title === p.title && old.author === p.author && old.year === p.year && !!old.missing === !!p.missing) return;
      const next = { id: p.id, title: p.title, author: p.author, year: p.year };
      if (p.missing) next.missing = true;
      papers().set(next.id, next);
      papersChanged = true;
    };
    const project = (id) => required(state.projects.find((p) => p.id === id));
    const task = (id) => required(state.tasks.find((t) => t.id === id));
    const create = (projectId, title2, paperId, planned = "", due = "") => {
      const item = {
        id: "task-" + (before.revision + 1) + "-" + state.tasks.length,
        projectId,
        title: assertText(title2),
        stage: "todo",
        planned: assertDate(planned),
        due: assertDate(due),
        createdAt: now,
        elapsed: 0,
        important: false,
        steps: []
      };
      if (paperId) item.paperId = paperId;
      if (state.tasks === before.tasks) state.tasks = before.tasks.slice();
      state.tasks.push(item);
      return item;
    };
    switch (command.type) {
      case "project": {
        const name = assertText(command.name);
        let collections = [...new Set(command.collections)];
        state.projects = before.projects.map((p) => p.id === command.id ? { ...p } : p);
        if (command.id) {
          const target = project(command.id);
          verifyProject(target, command.expected);
          const old = new Set(target.collections);
          const pending = new Set(target.pendingCollections);
          if (collections.length === old.size && collections.every((id) => old.has(id))) collections = target.collections;
          const outstanding = collections.filter((id) => !old.has(id) || pending.has(id));
          if (outstanding.length) target.pendingCollections = outstanding;
          else delete target.pendingCollections;
          Object.assign(target, { name, collections });
        } else {
          state.projects.push({
            id: "project-" + (before.revision + 1),
            name,
            collections,
            ...collections.length ? { pendingCollections: [...collections] } : {}
          });
        }
        break;
      }
      case "paper":
        upsert(command.paper);
        break;
      case "relink": {
        check(before.revision === command.revision, "任务已变更，请重新刷新文献");
        const sources = new Set(command.sources);
        const target = command.target;
        check(sources.size && !sources.has(target.id) && !target.missing);
        const library = target.id.split(":")[0];
        const linked2 = new Set(state.tasks.map((t) => t.paperId));
        for (const id of sources) {
          check(id.split(":")[0] === library && linked2.has(id));
        }
        upsert(target);
        for (const id of sources) papers().delete(id);
        papersChanged = true;
        state.tasks = state.tasks.map((t) => t.paperId && sources.has(t.paperId) ? { ...t, paperId: target.id } : t);
        state.results = state.results.map((r) => sources.has(r.paperId) ? { ...r, paperId: target.id } : r);
        const assigned = new Set(state.tasks.filter((t) => t.paperId === target.id).map((t) => t.projectId));
        state.candidates = state.candidates.filter((c) => !sources.has(c.paperId) && (c.paperId !== target.id || !assigned.has(c.projectId)));
        break;
      }
      case "scan": {
        const { projectId } = command;
        const target = project(projectId);
        if (command.expectedCollections) {
          const expected = new Set(command.expectedCollections);
          if (expected.size !== target.collections.length || !target.collections.every((id) => expected.has(id))) return before;
        }
        const baseline = command.baselineIds && new Set(command.baselineIds);
        if (target.pendingCollections) {
          const initialized = { ...target };
          delete initialized.pendingCollections;
          state.projects = state.projects.map((p) => p.id === projectId ? initialized : p);
        }
        const assigned = new Set(state.tasks.filter((t) => t.projectId === projectId).map((t) => t.paperId));
        const incoming = /* @__PURE__ */ new Set();
        for (const p of command.papers) {
          upsert(p);
          if (!assigned.has(p.id) && !p.missing) incoming.add(p.id);
          else incoming.delete(p.id);
        }
        state.candidates = state.candidates.filter((c) => c.projectId !== projectId || incoming.delete(c.paperId));
        if (!target.pendingCollections && !papersChanged && !incoming.size && state.candidates.length === before.candidates.length) return before;
        for (const paperId of incoming) {
          state.candidates.push({ projectId, paperId, fresh: baseline ? !baseline.has(paperId) : !command.initial, ignored: false });
        }
        break;
      }
      case "restore":
      case "ignore":
      case "admit": {
        project(command.projectId);
        const ids = new Set(command.paperIds);
        const selected = (c) => c.projectId === command.projectId && ids.has(c.paperId);
        const matches = state.candidates.filter(selected);
        const stale = "所选文献已变更，本项目未处理，请刷新后重新选择";
        check(ids.size && matches.length === ids.size, stale);
        for (const c of matches) {
          check(!required(papers().get(c.paperId)).missing, "文献关联已失效，本项目未处理，请刷新后重新选择");
          if (command.type !== "admit") check(c.ignored !== (command.type === "ignore"), stale);
        }
        if (command.type === "admit") {
          for (const c of matches) create(c.projectId, papers().get(c.paperId).title, c.paperId, command.planned);
          state.candidates = state.candidates.filter((c) => !selected(c));
        } else {
          const ignored = command.type === "ignore";
          state.candidates = state.candidates.map((c) => selected(c) ? { ...c, ignored } : c);
        }
        break;
      }
      case "schedule": {
        const planned = assertDate(command.planned);
        const expected = new Map(command.items.map((item) => [item.id, item.planned]));
        check(expected.size && expected.size === command.items.length, "请选择不重复的任务");
        const stale = "所选任务已完成、移除或改期，本次未排期，请刷新后重新选择";
        state.tasks = state.tasks.map((t) => {
          if (!expected.has(t.id)) return t;
          check(t.stage !== "done" && t.planned === expected.get(t.id), stale);
          expected.delete(t.id);
          return t.planned === planned ? t : { ...t, planned };
        });
        check(expected.size === 0, stale);
        break;
      }
      case "todo":
        create("", command.title, void 0, command.planned).kind = "todo";
        break;
      case "create": {
        const { paper, projectId } = command;
        if (projectId) project(projectId);
        if (paper) {
          upsert(paper);
          check(!paper.missing, "文献关联已失效");
          if (state.tasks.some((t) => t.paperId === paper.id && t.projectId === projectId)) break;
          state.candidates = state.candidates.filter((c) => c.projectId !== projectId || c.paperId !== paper.id);
        }
        const created = create(projectId, command.title, paper?.id, command.planned, command.due);
        const { stage, important, profile } = command;
        if (stage !== void 0 || important !== void 0 || profile !== void 0) {
          editTask(state, { type: "edit", id: created.id, changes: { stage, important, profile } }, now);
        }
        break;
      }
      case "edit":
        editTask(state, command, now);
        break;
      case "step": {
        const current = task(command.id);
        const next = changeStep(current, command);
        if (next === current) return before;
        state.tasks = state.tasks.map((t) => t === current ? next : t);
        break;
      }
      case "start": {
        if (state.focus?.taskId === command.id) break;
        if (command.id === null) {
          finishFocus(state, now);
          state.freeElapsed ??= 0;
          state.focus = { taskId: null, since: now, startedRevision: before.revision + 1 };
          break;
        }
        const target = task(command.id);
        check(target.stage !== "done", "已完成任务无法直接开始专注");
        finishFocus(state, now);
        if (target.stage === "todo" && target.kind !== "todo") target.stage = "skim";
        state.focus = { taskId: target.id, since: now, startedRevision: before.revision + 1 };
        break;
      }
      case "stop":
        if (state.focus?.taskId === command.id) finishFocus(state, now);
        break;
      case "endFree":
        if (state.focus?.taskId === null) {
          state.sessions = before.sessions.slice();
          finishFocus(state, now);
        }
        delete state.freeElapsed;
        break;
      case "history": {
        const all = new Map(state.results.map((r) => [r.id, r]));
        for (const id of command.removeIds ?? []) all.delete(id);
        for (const r of command.results) {
          const old = all.get(r.id);
          if (old) {
            check(old.paperId === r.paperId && old.kind === r.kind, "成果来源不一致");
            if (old.title !== r.title) all.set(r.id, { ...old, title: r.title });
          } else all.set(r.id, { id: r.id, title: r.title, kind: r.kind, paperId: r.paperId, createdAt: r.createdAt });
        }
        state.results = [];
        for (const previous of before.results) {
          const retained = all.get(previous.id);
          if (retained) {
            state.results.push(retained);
            all.delete(previous.id);
          }
        }
        for (const added of all.values()) state.results.push(added);
        break;
      }
      case "result": {
        const r = command.result;
        state.results = before.results.map((item) => item.id === r.id ? { ...item } : item);
        const existing = state.results.find((item) => item.id === r.id);
        if (existing) {
          check(existing.paperId === r.paperId && existing.kind === r.kind, "成果来源不一致");
          existing.title = r.title;
        } else {
          const current = state.focus?.taskId ? task(state.focus.taskId) : void 0;
          const record2 = { id: r.id, title: r.title, paperId: r.paperId, kind: r.kind, createdAt: r.createdAt };
          if (!command.historical && current && current.paperId === r.paperId && (!r.taskId || r.taskId === current.id)) {
            state.results.push({ ...record2, taskId: current.id });
          } else state.results.push(record2);
        }
        break;
      }
      case "assign": {
        state.results = before.results.map((r2) => r2.id === command.resultId ? { ...r2 } : r2);
        const r = required(state.results.find((item) => item.id === command.resultId));
        if (command.taskId) {
          check(task(command.taskId).paperId === r.paperId, "成果只能关联同一文献的任务");
          r.taskId = command.taskId;
        } else delete r.taskId;
        break;
      }
      case "layout":
        state.settings = { ...state.settings, windowed: command.windowed };
        break;
      case "settings":
        state.settings = { ...state.settings, notes: command.notes, tags: command.tags };
        break;
      default:
        throw new Error("不支持的工作台操作");
    }
    if (papersChanged) state.papers = Array.from(papers().values());
    const changed = Object.keys(before).some((key) => {
      const a = state[key], b = before[key];
      if (a === b) return false;
      if (Array.isArray(a) && Array.isArray(b)) return a.length !== b.length || a.some((item, i) => item !== b[i] && JSON.stringify(item) !== JSON.stringify(b[i]));
      return JSON.stringify(a) !== JSON.stringify(b);
    });
    if (!changed) return before;
    state.revision++;
    assertState(state);
    return state;
  }

  // src/research/database.ts
  var kinds = ["projects", "papers", "tasks", "candidates", "results", "sessions"];
  function rowsOf(s, compare2) {
    const rows = /* @__PURE__ */ new Map();
    for (const kind of kinds) {
      if (s[kind] === compare2?.[kind]) continue;
      const retained = compare2 && kind === "candidates" && compare2.candidates.length !== s.candidates.length ? new Set(compare2.candidates) : void 0;
      s[kind].forEach((record2, index) => {
        if (record2 === compare2?.[kind][index] || retained?.has(record2)) return;
        const identity = "id" in record2 ? record2.id : "paperId" in record2 ? [record2.projectId, record2.paperId] : index;
        const pair = "projectId" in record2 && record2.paperId ? JSON.stringify([record2.projectId, record2.paperId]) : null;
        rows.set(JSON.stringify([kind, identity]), [kind, JSON.stringify(record2), pair]);
      });
    }
    return rows;
  }
  async function verifyBase(db, before) {
    const rows = await db.execute("SELECT revision, (SELECT count(*) FROM records) AS records_count FROM workspace WHERE singleton = 1");
    check(rows[0]?.getResultByName("revision") === before.revision, "工作台数据已由其他实例修改，请重新打开");
    check(rows[0].getResultByName("records_count") === kinds.reduce((n, k) => n + before[k].length, 0), "工作台记录缺失，停止写入");
  }
  async function write(db, before, next) {
    const prev = rowsOf(before ?? emptyState(), next);
    const data = rowsOf(next, before ?? void 0);
    const removed = [...prev.keys()].filter((k) => !data.has(k));
    for (let i = 0; i < removed.length; i += 200) {
      const keys2 = removed.slice(i, i + 200);
      await db.execute("DELETE FROM records WHERE id IN (" + keys2.map(() => "?").join(",") + ")", keys2);
    }
    const changes = [...data].filter(([k, entry]) => prev.get(k)?.[1] !== entry[1]);
    for (let i = 0; i < changes.length; i += 100) {
      const entries = changes.slice(i, i + 100);
      await db.execute(
        "INSERT INTO records (id,kind,body,project_paper) VALUES " + entries.map(() => "(?,?,?,?)").join(",") + " ON CONFLICT(id) DO UPDATE SET body=excluded.body, project_paper=excluded.project_paper",
        entries.flatMap(([k, row]) => [k, ...row])
      );
    }
    const meta = JSON.stringify({ focus: next.focus, freeElapsed: next.freeElapsed, settings: next.settings, counts: kinds.map((k) => next[k].length) });
    await db.execute("INSERT INTO workspace (singleton,revision,meta) VALUES (1,?,?) ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision, meta=excluded.meta", [next.revision, meta]);
  }
  async function initialize(db, state) {
    assertState(state);
    await db.executeTransaction(async () => {
      await db.execute("CREATE TABLE workspace (singleton INTEGER PRIMARY KEY CHECK (singleton=1), revision INTEGER NOT NULL, meta TEXT NOT NULL)");
      await db.execute("CREATE TABLE records (id TEXT NOT NULL PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, project_paper TEXT UNIQUE)");
      await db.execute("PRAGMA user_version = " + storageSchema);
      await write(db, null, state);
    });
  }
  async function commit(db, before, next) {
    await db.executeTransaction(async () => {
      await verifyBase(db, before);
      await write(db, before, next);
    });
  }
  async function readState(db) {
    const integrity = await db.execute("PRAGMA quick_check");
    check(integrity.length === 1 && integrity[0].getResultByName("quick_check") === "ok", "数据库完整性校验失败");
    const version2 = await db.execute("PRAGMA user_version");
    check(version2[0]?.getResultByName("user_version") === storageSchema, "不支持的工作台数据库版本");
    const header = await db.execute("SELECT revision,meta FROM workspace WHERE singleton = 1");
    check(header.length === 1, "工作台数据头缺失");
    const meta = JSON.parse(String(header[0].getResultByName("meta")));
    fields("meta", meta);
    check(Array.isArray(meta.counts) && meta.counts.length === kinds.length);
    const state = emptyState();
    state.revision = Number(header[0].getResultByName("revision"));
    state.focus = meta.focus;
    state.settings = meta.settings;
    if (meta.freeElapsed !== void 0) state.freeElapsed = meta.freeElapsed;
    const records = await db.execute("SELECT id,kind,body,project_paper FROM records ORDER BY rowid");
    for (const row of records) {
      const kind = row.getResultByName("kind");
      check(kinds.includes(kind));
      state[kind].push(JSON.parse(String(row.getResultByName("body"))));
    }
    check(kinds.every((key, i) => state[key].length === meta.counts[i]), "工作台记录缺失");
    validateSnapshot(state);
    assertState(state);
    const expected = rowsOf(state);
    for (const row of records) {
      const entry = expected.get(String(row.getResultByName("id")));
      check(entry && entry[0] === row.getResultByName("kind") && entry[2] === row.getResultByName("project_paper") && entry[1] === row.getResultByName("body"), "工作台数据索引不一致");
    }
    return state;
  }

  // src/research/store.ts
  function paths(env2) {
    check(env2.dir && env2.dir.trim(), "Zotero 数据目录不可用");
    const { PathUtils: path, IOUtils: io } = env2;
    const root = path.join(env2.dir, "taskflow-research");
    const marker = path.join(env2.dir, "taskflow-research.active.json");
    const manual = path.join(root, "backup.json");
    const automatic = path.join(root, "last-close.json");
    const cache = path.join(root, "focus-cache.json");
    const save = (file, payload) => io.writeUTF8(file, JSON.stringify(payload, null, 2) + "\n", { tmpPath: file + ".tmp", flush: true });
    const read = async (file) => JSON.parse(await io.readUTF8(file));
    const connect2 = (file) => {
      const { Sqlite } = env2.ChromeUtils.importESModule("resource://gre/modules/Sqlite.sys.mjs");
      return Sqlite.openConnection({ path: path.join(root, file) });
    };
    const location = async () => {
      const entry = await read(marker);
      fields("marker", entry);
      check(entry.schema === storageSchema && typeof entry.file === "string" && workspaceName.test(entry.file), "工作台初始化记录损坏");
      const file = path.join(root, entry.file);
      check(await io.exists(file) && (await io.stat(file)).size > 0, "工作台数据库缺失或为空，请恢复备份");
      return entry.file;
    };
    const create = async (state) => {
      const file = "workspace-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + ".sqlite";
      check(!await io.exists(path.join(root, file)), "数据库文件已存在");
      const db = await connect2(file);
      try {
        await initialize(db, state);
        await readState(db);
      } finally {
        await db.close();
      }
      await save(marker, { schema: storageSchema, file });
      return file;
    };
    return { io, root, marker, manual, automatic, cache, save, read, connect: connect2, create, location };
  }
  async function restoreStore(env2) {
    const p = paths(env2);
    let latest;
    for (const file of [p.automatic, p.manual]) {
      try {
        if (!await p.io.exists(file)) continue;
        const backup = await p.read(file);
        fields("backup", { savedAt: 0, ...backup });
        check(backup?.format === "taskflow-research" && backup.schema === storageSchema, "备份格式不受支持");
        const state2 = backup.state;
        validateSnapshot(state2);
        assertState(state2);
        const savedAt = backup.savedAt === void 0 ? (await p.io.stat(file)).lastModified ?? 0 : backup.savedAt;
        check(Number.isSafeInteger(savedAt) && savedAt >= 0 && savedAt <= 864e13);
        if (!latest || savedAt > latest.savedAt || savedAt === latest.savedAt && state2.revision > latest.state.revision) {
          latest = { savedAt, state: state2 };
        }
      } catch {
      }
    }
    check(latest, "未找到通过校验的新版工作台备份");
    const state = latest.state;
    state.focus = null;
    state.revision++;
    await p.create(state);
  }
  async function switchGeneration(env2, incoming, before) {
    const p = paths(env2);
    validateSnapshot(incoming);
    assertState(incoming);
    check(!incoming.focus);
    const next = copy(incoming);
    next.settings.notes = false;
    next.settings.tags = false;
    next.revision = Math.max(before?.revision ?? 0, next.revision) + 1;
    assertState(next);
    if (!await p.io.exists(p.root)) await p.io.makeDirectory(p.root, { ignoreExisting: false });
    const marker = await p.io.exists(p.marker) ? await p.io.readUTF8(p.marker) : null;
    if (before) {
      const file = await p.location();
      const db = await p.connect(file);
      try {
        check(!before.focus && JSON.stringify(await readState(db)) === JSON.stringify(before), "Workspace changed");
      } finally {
        await db.close();
      }
    } else {
      let readable = false;
      try {
        const db = await p.connect(await p.location());
        try {
          await readState(db);
          readable = true;
        } finally {
          await db.close();
        }
      } catch {
      }
      check(!readable, "Workspace is readable again");
    }
    check((await p.io.exists(p.marker) ? await p.io.readUTF8(p.marker) : null) === marker);
    await p.create(next);
    return async () => {
      if (marker === null) await p.io.remove(p.marker, { ignoreAbsent: true });
      else await p.io.writeUTF8(p.marker, marker, { tmpPath: p.marker + ".tmp", flush: true });
    };
  }
  async function openStore(env2) {
    const p = paths(env2);
    if (!await p.io.exists(p.marker)) {
      if (await p.io.exists(p.root)) {
        check((await p.io.getChildren(p.root)).length === 0, "工作台初始化记录缺失，请恢复备份");
      } else await p.io.makeDirectory(p.root, { ignoreExisting: false });
      await p.create(emptyState());
    }
    const file = await p.location();
    const db = await p.connect(file);
    let state;
    async function clearCache() {
      try {
        await p.io.remove(p.cache, { ignoreAbsent: true });
      } catch (error) {
        env2.reportCacheError?.(error);
      }
    }
    try {
      state = await readState(db);
      if (state.focus) {
        let through;
        try {
          if (await p.io.exists(p.cache) && (await p.io.stat(p.cache)).size <= 4096) {
            through = recoveryTime(await p.read(p.cache), state, file, Date.now());
          }
        } catch (error) {
          env2.reportCacheError?.(error);
        }
        const next = transition(state, { type: "stop", id: state.focus.taskId }, through ?? state.focus.since);
        await commit(db, state, next);
        state = next;
        await clearCache();
      }
    } catch (error) {
      await db.close();
      throw error;
    }
    const listeners = /* @__PURE__ */ new Set();
    let snapshotText;
    const snapshot = () => JSON.parse(snapshotText ??= JSON.stringify(state));
    let tail = Promise.resolve();
    let closing;
    function enqueue(action) {
      if (closing) return Promise.reject(new Error("工作台已关闭"));
      const result = tail.then(action);
      tail = result.catch(() => {
      });
      return result;
    }
    async function verifyLocation() {
      check(await p.location() === file, "工作台数据库已更换，请重新打开");
    }
    let cancelCheckpoint;
    function scheduleCheckpoint() {
      if (closing || !state.focus || cancelCheckpoint || !env2.schedule) return;
      cancelCheckpoint = env2.schedule(() => {
        if (closing) return;
        void enqueue(async () => {
          const record2 = focusCache(state, file, Date.now());
          if (!record2) return;
          await verifyLocation();
          const rows = await db.execute("SELECT revision FROM workspace WHERE singleton = 1");
          check(rows[0]?.getResultByName("revision") === state.revision, "数据库版本已变化，停止本次缓存写入");
          await p.save(p.cache, record2);
        }).catch((error) => env2.reportCacheError?.(error)).finally(() => {
          cancelCheckpoint = void 0;
          scheduleCheckpoint();
        });
      }, 15e3);
    }
    async function apply(command, at) {
      const next = transition(state, command, at);
      if (next === state) return;
      await verifyLocation();
      await commit(db, state, next);
      const wasActive = !!state.focus;
      state = next;
      snapshotText = void 0;
      if (state.focus) scheduleCheckpoint();
      else if (wasActive) {
        cancelCheckpoint?.();
        cancelCheckpoint = void 0;
        await clearCache();
      }
      for (const listener of [...listeners]) {
        try {
          listener(snapshot());
        } catch {
        }
      }
    }
    async function capture() {
      await verifyLocation();
      const persisted = await readState(db);
      check(JSON.stringify(persisted) === JSON.stringify(state), "工作台数据已更改，保留原备份");
      const saved = state.focus ? transition(state, { type: "stop", id: state.focus.taskId }, Date.now()) : state;
      return { format: "taskflow-research", schema: storageSchema, savedAt: Date.now(), state: copy(saved) };
    }
    async function backup(target) {
      await p.save(target, await capture());
    }
    return {
      snapshot,
      subscribe(listener) {
        check(!closing, "工作台已关闭");
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      dispatch(command) {
        const queued = copy(command);
        const at = Date.now();
        return enqueue(() => apply(queued, at));
      },
      async capture() {
        let result;
        await enqueue(async () => {
          result = await capture();
        });
        check(result);
        return result;
      },
      backup: () => enqueue(() => backup(p.manual)),
      close() {
        if (!closing) {
          cancelCheckpoint?.();
          cancelCheckpoint = void 0;
          const at = Date.now();
          closing = tail.then(async () => {
            try {
              if (state.focus) await apply({ type: "stop", id: state.focus.taskId }, at);
              await backup(p.automatic);
            } finally {
              listeners.clear();
              await db.close();
            }
          });
        }
        return closing;
      }
    };
  }

  // src/host/archives.ts
  function parseArchive(files) {
    check(Object.keys(files).length === 1 && Object.hasOwn(files, "backup.json"));
    const b = JSON.parse(files["backup.json"]);
    fields("backup", b);
    check(b.format === "taskflow-research" && b.schema === storageSchema && Number.isSafeInteger(b.savedAt) && b.savedAt >= 0 && b.savedAt <= 864e13);
    validateSnapshot(b.state);
    assertState(b.state);
    check(b.state.focus === null);
    return b;
  }
  function archives(host, version2, db, failed) {
    const z = host.Zotero;
    const options = { plugin: "TaskFlow", addonId: "taskflow@groele.org", version: version2, host, sources: () => [] };
    const core = createBackup(options);
    const { digest } = backupPaths(options);
    const prefix = "extensions.taskflow.backup.";
    const get = (key) => z.Prefs.get(prefix + key, true);
    const set = (key, value) => z.Prefs.set(prefix + key, value, true);
    const settings = () => {
      const p = JSON.parse(get("policy") || "{}");
      return {
        root: typeof p.root === "string" ? p.root : "",
        auto: p.auto !== false,
        hours: Number.isInteger(p.hours) && p.hours >= 1 && p.hours <= 168 ? p.hours : 24,
        keep: Number.isInteger(p.keep) && p.keep >= 2 && p.keep <= 100 ? p.keep : 11
      };
    };
    const payload = (b) => ({ "backup.json": JSON.stringify(b, null, 2) + "\n" });
    async function configure(p) {
      check(!get("pending"));
      check(Number.isInteger(p.hours) && p.hours >= 1 && p.hours <= 168);
      check(Number.isInteger(p.keep) && p.keep >= 2 && p.keep <= 100);
      const old = settings();
      if (p.root !== old.root) await core.validateRoot(p.root);
      set("policy", JSON.stringify(p));
      if (old.root !== p.root) set("last", "");
    }
    let busy;
    let stopped = false;
    let timer;
    async function run(work) {
      check(!busy && !stopped);
      try {
        busy = work();
        return await busy;
      } finally {
        busy = void 0;
      }
    }
    async function save(auto = false) {
      return run(async () => {
        const p = settings();
        const last = JSON.parse(get("last") || "{}");
        const now = Date.now();
        if (auto && (!p.auto || get("pending") || now >= last.time && now - last.time < p.hours * 36e5)) return;
        const b = await db().capture();
        if (auto && !b.state.revision && !b.state.tasks.length) return;
        const hash = (await digest(JSON.stringify(b.state))).sha256;
        if (auto && last.hash === hash && last.id) {
          const old = await core.read(p.root, last.id).then(parseArchive).catch(() => void 0);
          if (old && JSON.stringify(old.state) === JSON.stringify(b.state)) {
            set("last", JSON.stringify({ ...last, time: now }));
            return;
          }
        }
        const folder = await core.save(p.root, payload(b), auto ? "auto" : "manual", p.keep);
        set("last", JSON.stringify({ time: now, id: host.PathUtils.filename(folder), hash }));
        if (!auto || !["restored", "rejected"].includes(get("status"))) set("status", "saved");
      });
    }
    async function schedule() {
      if (stopped) return;
      try {
        if (!busy && !failed()) await save(true);
      } catch (error) {
        z.logError(error);
        set("status", "error");
      } finally {
        if (!stopped) timer = setTimeout(schedule, 15 * 60 * 1e3);
      }
    }
    async function request(id, confirm) {
      return run(async () => {
        const p = settings();
        const files = await core.read(p.root, id);
        const incoming = parseArchive(files);
        if (!confirm(incoming)) return false;
        let previous = "";
        if (!failed()) {
          check(!db().snapshot().focus);
          const current = await db().capture();
          check(!db().snapshot().focus && current.state.revision === db().snapshot().revision);
          const dir = await core.save(p.root, payload(current), "pre-restore", p.keep);
          previous = host.PathUtils.filename(dir);
        }
        set("pending", JSON.stringify({ id, previous, root: p.root, hash: (await digest(files["backup.json"])).sha256 }));
        return true;
      });
    }
    async function pending(env2) {
      const raw = get("pending");
      if (!raw) return;
      set("pending", "");
      try {
        const { id, previous, root, hash } = JSON.parse(raw);
        check(root === settings().root && typeof previous === "string");
        const files = await core.read(root, id);
        const b = parseArchive(files);
        check((await digest(files["backup.json"])).sha256 === hash);
        const before = previous ? parseArchive(await core.read(root, previous)).state : null;
        return await switchGeneration(env2, b.state, before);
      } catch (e) {
        z.logError(e);
        set("status", "rejected");
      }
    }
    return {
      settings,
      configure,
      request,
      pending,
      directory: () => core.directory(settings().root),
      async reveal() {
        const root = await core.validateRoot(settings().root);
        await z.launchFile(core.directory(root));
      },
      list: () => core.list(settings().root),
      verify: async (id) => parseArchive(await core.read(settings().root, id)),
      save: () => save(false),
      cancel: () => set("pending", ""),
      status: () => get("pending") ? "pending" : get("status") || "",
      outcome: (ok) => set("status", ok ? "restored" : "rejected"),
      start() {
        if (!stopped && timer === void 0) timer = setTimeout(schedule, 15e3);
      },
      async stop() {
        stopped = true;
        clearTimeout(timer);
        await busy?.catch(() => {
        });
      }
    };
  }

  // src/library/records.ts
  function ref(item) {
    if (!(Number(item?.libraryID) > 0) || !item?.key) throw new Error("Missing Zotero identity");
    return String(item.libraryID) + ":" + item.key;
  }
  function lookup(table, id) {
    const [lib, key] = id.split(":");
    return table.getByLibraryAndKey(Number(lib), key);
  }
  function serializePaper(item) {
    const paper = item.topLevelItem || item;
    const author = paper.getField?.("firstCreator") || paper.getCreators?.()[0]?.lastName || "";
    const date = String(paper.getField?.("date") || "");
    return {
      id: ref(paper),
      title: String(paper.getField?.("title") || paper.getDisplayTitle?.() || "").trim() || paper.key,
      author: String(author),
      year: date.match(/\b\d{4}\b/)?.[0] || "",
      missing: !!paper.deleted
    };
  }
  function listCollections(z) {
    const libs = z.Libraries.getAll?.() || [{ libraryID: z.Libraries.userLibraryID }];
    const result = [];
    for (const lib of libs) {
      if (!lib.libraryID) continue;
      const paths2 = [];
      for (const c of z.Collections.getByLibrary(lib.libraryID, true)) {
        if (c.deleted) continue;
        paths2.length = Math.max(0, c.level || 0);
        paths2.push(c.name);
        const path = (libs.length > 1 && lib.name ? [lib.name, ...paths2] : paths2).join(" / ");
        result.push({ id: ref(c), name: path });
      }
    }
    return result;
  }
  function resultLink(child) {
    if (!child || child.deleted || child.parentItem?.deleted || child.topLevelItem?.deleted || !child.topLevelItem?.isRegularItem?.()) return null;
    const note = child.isNote?.();
    if (!note && !child.isAnnotation?.()) return null;
    const title2 = note ? child.getNoteTitle?.() : child.annotationText || child.annotationComment || child.annotationPageLabel;
    return {
      id: ref(child),
      paperId: ref(child.topLevelItem),
      title: String(title2 || "").trim().slice(0, 180) || child.key,
      kind: note ? "note" : "annotation",
      createdAt: Date.parse(String(child.dateAdded || "").replace(" ", "T") + "Z") || Date.now()
    };
  }
  function* childResults(z, item, attachments) {
    for (const note of item.getNotes?.() || []) yield z.Items.get(note);
    for (const id of item.getAttachments?.() || []) {
      const attachment = z.Items.get(id);
      if (!attachment || attachment.deleted || !attachment.isFileAttachment?.()) continue;
      attachments.set(attachment.id, ref(item));
      for (const child of attachment.getAnnotations()) yield child;
    }
  }
  async function reveal(z, paperId, resultId, active) {
    const library = z.Libraries.get?.(Number(paperId.split(":")[0]));
    await library?.waitForDataLoad?.("item");
    if (!active()) return;
    const item = lookup(z.Items, paperId);
    if (!item || item.deleted) throw new Error("Zotero item unavailable");
    const pane = z.getActiveZoteroPane?.() || z.getMainWindow()?.ZoteroPane;
    if (resultId) {
      const child = lookup(z.Items, resultId);
      if (!child || child.deleted || ref(child.topLevelItem) !== paperId) throw new Error("Zotero result unavailable");
      if (child.isNote?.()) return pane.openNote(child.id);
      if (child.isAnnotation?.()) return z.Reader.open(child.parentItemID, { annotationID: child.key });
    }
    const best = await item.getBestAttachment?.();
    if (!active()) return;
    if (best && !best.deleted) return pane.viewAttachment(best.id);
    return pane.selectItem(item.id);
  }

  // src/library/writeback.ts
  function receiptKey(paperId) {
    return "extensions.taskflow.workspace.links." + paperId.replace(":", ".");
  }
  function readReceipt(z, paperId) {
    const raw = z.Prefs.get(receiptKey(paperId), true);
    if (!raw) return {};
    const receipt = JSON.parse(raw);
    if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) throw new Error("Invalid TaskFlow receipt");
    return receipt;
  }
  function record(z, paperId, receipt) {
    z.Prefs.set(receiptKey(paperId), JSON.stringify(receipt), true);
  }
  function isManaged(z, paperId, noteId) {
    return readReceipt(z, paperId).note?.id === noteId;
  }
  function adoptReceipt(z, sources, target) {
    const dest = readReceipt(z, target);
    if (dest.note || dest.creating) return;
    const moved = [];
    for (const source of sources) {
      const old = readReceipt(z, source);
      if (!old.note) continue;
      const note = lookup(z.Items, old.note.id);
      if (note?.isNote?.() && !note.deleted && ref(note) === old.note.id && note.topLevelItem && ref(note.topLevelItem) === target) {
        moved.push(old.note);
      }
    }
    if (moved.length === 1) record(z, target, { ...dest, note: moved[0] });
  }
  var labels2 = {
    todo: ["待阅读", "To read"],
    skim: ["泛读", "Skimming"],
    deep: ["精读", "Deep reading"],
    done: ["已完成", "Done"]
  };
  var entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  var escape = (s) => s.replace(/[&<>"']/g, (char) => entities[char]);
  function progress(projectNames, tasks, lang) {
    const lines = tasks.map((task) => {
      const project = projectNames.get(task.projectId);
      const label = (project ? project + " · " : "") + task.title;
      const date = task.due ? " · " + task.due : "";
      return "<li>" + escape(label) + " — " + labels2[task.stage][lang] + escape(date) + "</li>";
    });
    return "<h2>Zotero TaskFlow · " + (lang ? "Reading progress" : "研读进度") + "</h2><ul>" + lines.join("") + "</ul>";
  }
  async function writeNote(z, item, receipt, html2) {
    const paperId = ref(item);
    const checksum = (text) => z.Utilities.Internal.md5(text);
    const previous = receipt.note;
    let note;
    if (receipt.creating) throw new Error("Unconfirmed previous note save. Refusing to duplicate it.");
    if (previous) {
      note = lookup(z.Items, previous.id);
      if (!note || note.deleted || !note.isNote?.() || ref(note) !== previous.id || note.libraryID !== item.libraryID || note.parentItemID !== item.id || !note.isEditable?.() || checksum(note.getNote()) !== previous.checksum) {
        throw new Error("TaskFlow note is missing, edited or read-only");
      }
      if (note.getNote() === html2) return;
    } else {
      note = new z.Item("note");
      note.libraryID = item.libraryID;
      note.parentID = item.id;
    }
    const old = previous ? note.getNote() : "";
    note.setNote(html2);
    const expected = note.getNote();
    const hash = checksum(expected);
    if (!previous) {
      receipt.creating = true;
      record(z, paperId, receipt);
    }
    try {
      await note.saveTx();
    } catch (error) {
      if (!previous && (!note.key || !lookup(z.Items, ref(note)))) {
        delete receipt.creating;
        record(z, paperId, receipt);
      }
      if (previous && note.getNote() === expected) note.setNote(old);
      throw error;
    }
    delete receipt.creating;
    receipt.note = { id: ref(note), checksum: hash };
    record(z, paperId, receipt);
  }
  var statuses = ["TaskFlow · To read", "TaskFlow · Reading", "TaskFlow · Done"];
  async function writeTag(z, item, receipt, tasks) {
    const tag = statuses[tasks.every((t) => t.stage === "done") ? 2 : tasks.some((t) => t.stage === "skim" || t.stage === "deep" || t.stage === "done") ? 1 : 0];
    const previous = receipt.tag;
    const remove = previous && previous !== tag && statuses.includes(previous) && item.hasTag(previous);
    const add = !item.hasTag(tag);
    if (!remove && !add) return;
    if (remove) item.removeTag(previous);
    if (add) item.addTag(tag);
    try {
      await item.saveTx();
    } catch (error) {
      if (remove) item.addTag(previous);
      if (add) item.removeTag(tag);
      throw error;
    }
    receipt.tag = add ? tag : void 0;
    record(z, ref(item), receipt);
  }
  function assertWriteTarget(item, paperId) {
    if (ref(item) !== paperId || !item.isRegularItem?.()) throw new Error("TaskFlow paper identity changed");
    if (item.deleted || !item.isEditable?.()) throw new Error("Read-only Zotero item");
  }
  async function writeProgress(z, state, ids, active) {
    if (!state.settings.tags && !state.settings.notes) return;
    const grouped = /* @__PURE__ */ new Map();
    for (const task of state.tasks) {
      if (!task.paperId || !ids.has(task.paperId)) continue;
      const list = grouped.get(task.paperId) || [];
      list.push(task);
      grouped.set(task.paperId, list);
    }
    const failures = [];
    let projectNames;
    for (const [paperId, tasks] of grouped) {
      if (!active()) return;
      try {
        const item = lookup(z.Items, paperId);
        if (!item || item.deleted) continue;
        assertWriteTarget(item, paperId);
        const receipt = readReceipt(z, paperId);
        if (state.settings.notes) {
          try {
            projectNames ??= new Map(state.projects.map((p) => [p.id, p.name]));
            await writeNote(z, item, receipt, progress(projectNames, tasks, z.locale?.startsWith("zh") ? 0 : 1));
          } catch (error) {
            failures.push(error);
          }
        }
        if (active() && state.settings.tags) {
          assertWriteTarget(item, paperId);
          await writeTag(z, item, receipt, tasks);
        }
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, "TaskFlow writeback failed. Check permissions and note edits, then refresh.");
  }

  // src/library/replacements.ts
  function absent(z, id) {
    const item = lookup(z.Items, id);
    return !item || item.deleted;
  }
  async function replacements(z, source) {
    const [library, key] = source.split(":");
    if (!key || source !== library + ":" + key) return [];
    const id = Number(library);
    if (!Number.isSafeInteger(id) || id <= 0 || !/^[A-Za-z0-9]+$/.test(key) || !z.URI?.getLibraryURI || !z.Relations?.getByPredicateAndObject) return [];
    if (z.Libraries.get && !z.Libraries.get(id)) return [];
    const prefix = z.URI.getLibraryURI(id);
    if (!prefix) return [];
    const uri = prefix + "/items/" + key;
    const predicate = z.Relations.replacedItemPredicate || "dc:replaces";
    const rows = await z.Relations.getByPredicateAndObject("item", predicate, uri);
    const confirmed = /* @__PURE__ */ new Map();
    for (const item of rows) {
      if (!item || item.libraryID !== id || item.key === key || item.deleted || !item.isRegularItem?.()) continue;
      const relations = item.getRelationsByPredicate?.(predicate) ?? item.getRelations?.()?.[predicate];
      if (!(Array.isArray(relations) ? relations.includes(uri) : relations === uri)) continue;
      confirmed.set(ref(item), serializePaper(item));
    }
    return [...confirmed.values()];
  }
  function conflicts(z, state, sources, target) {
    const projects = /* @__PURE__ */ new Set();
    for (const task of state.tasks) {
      if (!task.paperId || !(task.paperId === target || sources.has(task.paperId))) continue;
      if (projects.has(task.projectId)) return true;
      projects.add(task.projectId);
    }
    for (const previous of state.results) {
      if (!sources.has(previous.paperId)) continue;
      const child = resultLink(lookup(z.Items, previous.id));
      if (!child || child.kind !== previous.kind || child.paperId !== target) return true;
    }
    return false;
  }
  function mergeResolver(z, store, current, active, warn) {
    const unresolved = /* @__PURE__ */ new Set();
    return async function repair(ids) {
      const linked2 = new Set(current().tasks.map((t) => t.paperId));
      const missing = [...ids].filter((id) => linked2.has(id) && absent(z, id));
      const groups = /* @__PURE__ */ new Map();
      for (const id of ids) unresolved.delete(id);
      for (const source of missing) {
        if (!active()) return;
        const matches = await replacements(z, source);
        if (matches.length > 1) unresolved.add(source);
        if (matches.length !== 1) continue;
        const target = matches[0];
        const group = groups.get(target.id) || { target, sources: /* @__PURE__ */ new Set() };
        group.sources.add(source);
        groups.set(target.id, group);
      }
      for (const { target, sources } of groups.values()) {
        if (!active()) return;
        const snapshot = current();
        if (absent(z, target.id) || [...sources].some((id) => !absent(z, id))) continue;
        if (conflicts(z, snapshot, sources, target.id)) {
          for (const source of sources) unresolved.add(source);
          continue;
        }
        await store.dispatch({ type: "relink", revision: snapshot.revision, sources: [...sources], target });
        if (!active()) return;
        ids.add(target.id);
        for (const source of sources) ids.delete(source);
        adoptReceipt(z, sources, target.id);
      }
      if (active()) warn(unresolved.size);
    };
  }

  // src/library/collection-scan.ts
  function samePaper(a, b) {
    return !!a && a.title === b.title && a.author === b.author && a.year === b.year && !!a.missing === !!b.missing;
  }
  function collectionScanner(z, store, itemIDs, collectionIDs, current, active, prepare) {
    const loaded = /* @__PURE__ */ new Map();
    function inspect(members, child, recent) {
      const paper = child.topLevelItem || child;
      if (child.deleted || paper.deleted || !paper.isRegularItem?.()) {
        members.delete(child.id);
        return;
      }
      const key = ref(paper);
      const entry = recent.get(key) || serializePaper(paper);
      recent.set(key, entry);
      itemIDs.set(paper.id, entry.id);
      members.set(child.id, entry);
    }
    function read(key, recent, changes) {
      const collection = lookup(z.Collections, key);
      if (!collection || collection.deleted) {
        loaded.delete(key);
        return /* @__PURE__ */ new Map();
      }
      collectionIDs.set(collection.id, key);
      const previous = loaded.get(key);
      if (previous && changes) {
        if (!changes.has(key)) return previous;
        const touched = changes.get(key);
        if (touched && typeof collection.hasItem === "function") {
          for (const id of touched) {
            if (collection.hasItem(id)) {
              const item = z.Items.get(id);
              if (!item) throw new Error("Zotero collection member unavailable");
              inspect(previous, item, recent);
            } else previous.delete(id);
          }
          return previous;
        }
      }
      const members = /* @__PURE__ */ new Map();
      for (const child of collection.getChildItems(false)) inspect(members, child, recent);
      loaded.set(key, members);
      return members;
    }
    async function scan(projects, changes) {
      if (!active()) return;
      const linked2 = new Set(current().projects.flatMap((p) => p.collections));
      for (const key of loaded.keys()) if (!linked2.has(key)) loaded.delete(key);
      for (const [cid, key] of collectionIDs) if (!linked2.has(key)) collectionIDs.delete(cid);
      const keys2 = new Set(projects.flatMap((p) => p.collections));
      await prepare(keys2);
      if (!active()) return;
      const snapshot = current();
      const known = new Map(snapshot.papers.map((p) => [p.id, p]));
      const recent = /* @__PURE__ */ new Map();
      const members = /* @__PURE__ */ new Map();
      const failed = /* @__PURE__ */ new Set();
      const failures = [];
      for (const key of keys2) {
        try {
          members.set(key, read(key, recent, changes));
        } catch (error) {
          loaded.delete(key);
          failed.add(key);
          failures.push(error);
        }
      }
      const candidatesByProject = /* @__PURE__ */ new Map();
      for (const candidate of snapshot.candidates) {
        const group = candidatesByProject.get(candidate.projectId) || /* @__PURE__ */ new Set();
        group.add(candidate.paperId);
        candidatesByProject.set(candidate.projectId, group);
      }
      const tasksByProject = /* @__PURE__ */ new Map();
      for (const task of snapshot.tasks) {
        if (!task.paperId) continue;
        const group = tasksByProject.get(task.projectId) || /* @__PURE__ */ new Set();
        group.add(task.paperId);
        tasksByProject.set(task.projectId, group);
      }
      for (const project of projects) {
        if (!active()) return;
        const state = current();
        const latest = state.projects.find((p) => p.id === project.id);
        if (!latest || JSON.stringify(latest.collections) !== JSON.stringify(project.collections)) continue;
        if (latest.collections.some((key) => failed.has(key))) continue;
        const pending = new Set(latest.pendingCollections);
        const baseline = /* @__PURE__ */ new Set();
        const papers = /* @__PURE__ */ new Map();
        for (const key of latest.collections) {
          for (const old of members.get(key).values()) {
            const paper = recent.get(old.id) || known.get(old.id) || old;
            papers.set(paper.id, paper);
            if (pending.has(key)) baseline.add(paper.id);
          }
        }
        if (!pending.size) {
          const assigned = tasksByProject.get(latest.id) || /* @__PURE__ */ new Set();
          const candidates = candidatesByProject.get(latest.id) || /* @__PURE__ */ new Set();
          let changed = false;
          for (const [id, paper] of papers) {
            if (!samePaper(known.get(id), paper) || !assigned.has(id) && !paper.missing && !candidates.delete(id)) {
              changed = true;
              break;
            }
          }
          if (!changed && !candidates.size) continue;
        }
        await store.dispatch({
          type: "scan",
          projectId: latest.id,
          initial: !!pending.size,
          expectedCollections: latest.collections,
          baselineIds: [...baseline],
          papers: [...papers.values()]
        });
      }
      if (failures.length) throw new AggregateError(failures, "Some linked collections are unavailable");
    }
    return { scan, clear: () => loaded.clear() };
  }

  // src/library/connect.ts
  function linked(state) {
    const ids = /* @__PURE__ */ new Set();
    for (const task of state.tasks) if (task.paperId) ids.add(task.paperId);
    return ids;
  }
  function taskIndex(state) {
    const names = new Map(state.projects.map((p) => [p.id, p.name]));
    return new Map(state.tasks.map((task) => [
      task.id,
      JSON.stringify([task.stage, task.title, task.due, names.get(task.projectId)])
    ]));
  }
  function connect(z, store, onError, onConflict = () => {
  }) {
    let current = store.snapshot();
    let papersById = new Map(current.papers.map((p) => [p.id, p]));
    let attached = true;
    let queue = Promise.resolve();
    function report(error) {
      z.logError?.(error);
      if (attached && onError) {
        try {
          onError(error);
        } catch (err) {
          z.logError?.(err);
        }
      }
    }
    function enqueue(callback) {
      const result = queue.then(() => attached ? callback() : void 0);
      queue = result.catch(report);
      return result;
    }
    const collectionIDs = /* @__PURE__ */ new Map();
    const itemIDs = /* @__PURE__ */ new Map();
    const resultIDs = /* @__PURE__ */ new Map();
    const attachmentIDs = /* @__PURE__ */ new Map();
    const trashed = /* @__PURE__ */ new Set();
    async function prepare(ids) {
      const libs = new Set(Array.from(ids, (id) => Number(id.split(":")[0])));
      for (const libraryID of libs) {
        if (!attached) return;
        const library = z.Libraries.get?.(libraryID);
        if (library) await library.waitForDataLoad?.("item");
      }
    }
    const { scan, clear } = collectionScanner(z, store, itemIDs, collectionIDs, () => current, () => attached, prepare);
    const repair = mergeResolver(z, store, () => current, () => attached, onConflict);
    async function update(id, taskId) {
      if (!attached) return;
      const child = z.Items.get(Number(id));
      if (!child || child.deleted) return;
      if (child.isRegularItem?.()) {
        if (!papersById.has(ref(child))) return;
        const paper = serializePaper(child);
        const previous = papersById.get(paper.id);
        if (previous) {
          if (!previous.missing && previous.title === paper.title && previous.author === paper.author && previous.year === paper.year) return;
          itemIDs.set(child.id, paper.id);
          await store.dispatch({ type: "paper", paper });
        }
        return;
      }
      const result = resultLink(child);
      let old = current.results.find((r) => r.id === ref(child));
      if (old && old.paperId !== result?.paperId) {
        const source = lookup(z.Items, old.paperId);
        if (!source || source.deleted) {
          await reconcile(/* @__PURE__ */ new Set([old.paperId]));
          old = current.results.find((r) => r.id === ref(child));
          if (!attached || old && old.paperId !== result?.paperId) return;
        }
      }
      if (old && old.paperId !== result?.paperId) {
        await store.dispatch({ type: "history", results: [], removeIds: [old.id] });
      }
      if (!attached || !result || !current.tasks.some((t) => t.paperId === result.paperId)) return;
      resultIDs.set(child.id, result.id);
      if (result.kind === "annotation") attachmentIDs.set(child.parentItemID, result.paperId);
      if (old?.title === result.title && old.paperId === result.paperId) return;
      if (result.kind === "note" && isManaged(z, result.paperId, result.id)) return;
      await store.dispatch({ type: "result", result: { ...result, taskId }, historical: !taskId });
    }
    async function reconcile(ids) {
      if (!ids.size) return;
      await prepare(ids);
      await repair(ids);
      if (!attached) return;
      const known = new Map(current.papers.map((p) => [p.id, p]));
      const history = [];
      const remove = /* @__PURE__ */ new Set();
      const existing = /* @__PURE__ */ new Map();
      for (const result of current.results) {
        if (!ids.has(result.paperId)) continue;
        const records = existing.get(result.paperId) || [];
        records.push(result);
        existing.set(result.paperId, records);
      }
      const recordsById = new Map(current.results.map((r) => [r.id, r]));
      for (const id of ids) {
        if (!attached) return;
        const paper = known.get(id);
        if (!paper) continue;
        const item = lookup(z.Items, id);
        if (!item || item.deleted) {
          if (!paper.missing) await store.dispatch({ type: "paper", paper: { ...paper, missing: true } });
          continue;
        }
        itemIDs.set(item.id, id);
        const metadata = serializePaper(item);
        if (paper.missing || paper.title !== metadata.title || paper.author !== metadata.author || paper.year !== metadata.year) {
          await store.dispatch({ type: "paper", paper: metadata });
        }
        for (const previous of existing.get(id) || []) {
          const child = lookup(z.Items, previous.id);
          if (!child || child.deleted || child.parentItem?.deleted || !child.topLevelItem || ref(child.topLevelItem) !== id) remove.add(previous.id);
        }
        for (const child of childResults(z, item, attachmentIDs)) {
          if (!attached) return;
          const result = resultLink(child);
          if (!result) continue;
          resultIDs.set(child.id, result.id);
          const prior = recordsById.get(result.id);
          if (prior && prior.paperId !== result.paperId) {
            const parent = lookup(z.Items, prior.paperId);
            if (!parent || parent.deleted) continue;
            remove.add(result.id);
          }
          if (prior?.title === result.title && !remove.has(result.id)) continue;
          if (result.kind === "note" && isManaged(z, id, result.id)) continue;
          history.push(result);
        }
      }
      if (attached && (history.length || remove.size)) {
        await store.dispatch({ type: "history", results: history, removeIds: [...remove] });
      }
    }
    async function write2(ids) {
      if (!attached || !ids.size) return;
      const state = current;
      await writeProgress(z, state, ids, () => attached && state.settings.notes === current.settings.notes && state.settings.tags === current.settings.tags);
    }
    async function refresh() {
      const ids = linked(current);
      await reconcile(ids);
      await scan(current.projects);
      await write2(ids);
    }
    const unsubscribe = store.subscribe((next) => {
      const old = current;
      current = next;
      papersById = new Map(next.papers.map((p) => [p.id, p]));
      if (!attached) return;
      const previous = new Map(old.projects.map((p) => [p.id, JSON.stringify(p.collections)]));
      const changed = next.projects.filter((p) => JSON.stringify(p.collections) !== previous.get(p.id));
      if (changed.length) void enqueue(() => scan(changed));
      const existing = linked(old);
      const incoming = new Set([...linked(next)].filter((id) => !existing.has(id)));
      if (incoming.size) void enqueue(() => reconcile(incoming));
      if (!next.settings.notes && !next.settings.tags) return;
      const all = old.settings.notes !== next.settings.notes || old.settings.tags !== next.settings.tags;
      const before = taskIndex(old);
      const after = taskIndex(next);
      const dirty = /* @__PURE__ */ new Set();
      for (const t of next.tasks) {
        if (t.paperId && (all || before.get(t.id) !== after.get(t.id))) dirty.add(t.paperId);
      }
      if (dirty.size) void enqueue(() => write2(dirty));
    });
    const pending = /* @__PURE__ */ new Set();
    const touches = /* @__PURE__ */ new Map();
    let fullRefresh = false;
    function requestScan(projects, force = true, history = false) {
      if (!projects.length && !history) return;
      const scheduled = pending.size > 0 || fullRefresh;
      fullRefresh ||= history;
      for (const project of projects) {
        pending.add(project.id);
        if (force) for (const key of project.collections) touches.set(key, null);
      }
      if (!scheduled) void enqueue(async () => {
        const work = current.projects.filter((p) => pending.has(p.id));
        const changes = new Map(touches);
        const includeHistory = fullRefresh;
        fullRefresh = false;
        pending.clear();
        touches.clear();
        if (includeHistory) await reconcile(linked(current));
        await scan(work, changes);
      });
    }
    function notify(event, type2, ids = [], extra = {}) {
      if (!attached) return;
      ids = ids || [];
      if (type2 === "collection" || type2 === "collection-item") {
        if (!current.projects.length) return;
        const keys2 = /* @__PURE__ */ new Set();
        for (const id of ids) {
          const [cid, member] = String(id).split("-").map(Number);
          const cached = collectionIDs.get(cid);
          if (cached) {
            keys2.add(cached);
            if (type2 === "collection" && event === "delete") collectionIDs.delete(cid);
          } else {
            const c = z.Collections.get(cid);
            if (c) {
              const key2 = ref(c);
              keys2.add(key2);
              if (current.projects.some((p) => p.collections.includes(key2))) collectionIDs.set(cid, key2);
            }
          }
          const key = cached || collectionIDs.get(cid);
          if (!key || !current.projects.some((p) => p.collections.includes(key))) continue;
          if (type2 !== "collection-item" || !member) touches.set(key, null);
          else if (touches.get(key) !== null) {
            const touched = touches.get(key) || /* @__PURE__ */ new Set();
            touched.add(member);
            touches.set(key, touched);
          }
        }
        const affected = current.projects.filter((p) => !ids.length || p.collections.some((id) => keys2.has(id)));
        requestScan(affected, !ids.length);
        return;
      }
      if (type2 !== "item") return;
      if (!ids.length || event === "refresh") {
        requestScan(current.projects, true, true);
        return;
      }
      if (!current.papers.length) return;
      const focusId = event === "add" ? current.focus?.taskId ?? void 0 : void 0;
      void enqueue(async () => {
        const affected = /* @__PURE__ */ new Set();
        const removeResults = /* @__PURE__ */ new Set();
        const projectIds = /* @__PURE__ */ new Set();
        const taskPapers = linked(current);
        const resultKeys = new Set(current.results.map((r) => r.id));
        for (const id of ids) {
          if (!attached) return;
          const numeric = Number(id);
          if (event === "delete" || event === "trash") {
            const metadata = extra?.[id]?.old || extra?.[id];
            const key = metadata?.key && metadata.libraryID ? ref(metadata) : itemIDs.get(numeric) || resultIDs.get(numeric);
            const parent = attachmentIDs.get(numeric);
            if (parent) affected.add(parent);
            if (key && resultKeys.has(key)) removeResults.add(key);
            if (key && taskPapers.has(key)) affected.add(key);
            if (key && papersById.has(key)) {
              for (const c of current.candidates) if (c.paperId === key) projectIds.add(c.projectId);
            }
            if (event === "trash" && key && papersById.has(key)) trashed.add(numeric);
            if (event === "delete") {
              trashed.delete(numeric);
              itemIDs.delete(numeric);
              resultIDs.delete(numeric);
              attachmentIDs.delete(numeric);
            }
          } else {
            const item = z.Items.get(numeric);
            if (!item || item.deleted) continue;
            if (item.isRegularItem?.()) {
              const paper = papersById.get(ref(item));
              if (!paper) continue;
              if (trashed.delete(numeric) || paper.missing || !itemIDs.has(numeric)) {
                if (taskPapers.has(paper.id)) affected.add(paper.id);
                for (const cid of item.getCollections?.() || []) {
                  const key = collectionIDs.get(cid);
                  if (key) {
                    for (const p of current.projects) if (p.collections.includes(key)) projectIds.add(p.id);
                  }
                }
              }
            }
            if (item.isAttachment?.() && item.topLevelItem?.isRegularItem?.()) {
              const parent = ref(item.topLevelItem);
              if (taskPapers.has(parent)) affected.add(parent);
            }
            await update(String(id), focusId);
          }
        }
        if (attached && removeResults.size) {
          for (const row of current.results) {
            if (!removeResults.has(row.id)) continue;
            const parent = lookup(z.Items, row.paperId);
            if (!parent || parent.deleted) removeResults.delete(row.id);
          }
        }
        if (attached && removeResults.size) {
          await store.dispatch({ type: "history", results: [], removeIds: [...removeResults] });
        }
        requestScan(current.projects.filter((p) => projectIds.has(p.id)));
        await reconcile(affected);
      });
    }
    let observer;
    try {
      observer = z.Notifier.registerObserver({ notify }, ["collection", "collection-item", "item"], "taskflow-research");
    } catch (error) {
      unsubscribe();
      throw error;
    }
    return {
      collections: () => listCollections(z),
      refresh: () => enqueue(refresh),
      open(paperId, resultId) {
        if (attached) void reveal(z, paperId, resultId, () => attached).catch(report);
      },
      dispose() {
        if (!attached) return queue;
        attached = false;
        unsubscribe();
        try {
          z.Notifier.unregisterObserver(observer);
        } catch (error) {
          report(error);
        }
        pending.clear();
        touches.clear();
        clear();
        collectionIDs.clear();
        itemIDs.clear();
        resultIDs.clear();
        attachmentIDs.clear();
        trashed.clear();
        return queue;
      }
    };
  }

  // src/host/workbench-tab.ts
  var html = "http://www.w3.org/1999/xhtml";
  var type = "taskflow";
  var title = "Zotero TaskFlow";
  var WorkbenchTabs = class {
    constructor(base2, log2) {
      this.base = base2;
      this.log = log2;
    }
    base;
    log;
    pages = /* @__PURE__ */ new Map();
    has(win) {
      return !!this.pages.get(win)?.frame.isConnected;
    }
    open(win) {
      const tabs = win?.Zotero_Tabs;
      if (!win || win.closed || !tabs?.add || !tabs.select || !tabs.close) throw Error("Zotero tabs unavailable");
      const previous = this.pages.get(win);
      if (previous) {
        if (previous.frame.isConnected) {
          try {
            tabs.select(previous.id);
            win.focus();
            return;
          } catch (error) {
            this.log(error);
          }
        }
        previous.close();
      }
      const doc = win.document;
      const style = doc.createElementNS(html, "style");
      style.textContent = `
   .icon-item-type[data-item-type="${type}"], .tab-icon[data-item-type="${type}"] {
     width:16px; height:16px; background:url("${this.base}icons/taskflow.svg") center/contain no-repeat !important;
   }`;
      const frame = doc.createElementNS(html, "iframe");
      frame.className = "taskflow-workbench-frame";
      frame.title = title;
      frame.style.cssText = "display:block;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;border:0";
      let closed = false;
      let id = "";
      const dispose = (removeTab) => {
        if (closed) return;
        closed = true;
        if (this.pages.get(win)?.frame === frame) this.pages.delete(win);
        frame.remove();
        style.remove();
        if (removeTab && id && !win.closed) {
          try {
            tabs.close(id);
          } catch (error) {
            this.log(error);
          }
        }
      };
      try {
        ;
        (doc.head || doc.documentElement).append(style);
        const tab = tabs.add({ type, title, select: true, data: { icon: type }, onClose: () => dispose(false) });
        id = tab?.id;
        if (!id || !tab.container || closed) throw Error("Zotero did not create the TaskFlow tab");
        Object.assign(tab.container.style, { display: "flex", minWidth: "0", minHeight: "0", overflow: "hidden" });
        this.pages.set(win, { id, frame, close: () => dispose(true) });
        frame.src = this.base + "index.html?mode=main";
        tab.container.append(frame);
        win.focus();
      } catch (error) {
        dispose(true);
        throw error;
      }
    }
    detach(win) {
      this.pages.get(win)?.close();
    }
    closeAll() {
      for (const page of this.pages.values()) page.close();
    }
  };

  // src/host/workspace-windows.ts
  var WorkspaceWindows = class {
    constructor(base2, popup, save, log2) {
      this.popup = popup;
      this.save = save;
      this.log = log2;
      this.tabs = new WorkbenchTabs(base2, log2);
    }
    popup;
    save;
    log;
    tabs;
    popups = /* @__PURE__ */ new Map();
    pending = /* @__PURE__ */ new Map();
    owner(view) {
      for (const [owner, popup] of this.popups) if (popup === view) return owner;
      return view.parent;
    }
    showPopup(owner) {
      const existing = this.popups.get(owner);
      if (existing && !existing.closed) {
        existing.focus();
        return;
      }
      const win = this.popup(owner);
      if (!win || win.closed) throw Error("Workspace window unavailable");
      this.popups.set(owner, win);
      win.addEventListener("load", () => {
        win.addEventListener("unload", () => {
          if (this.popups.get(owner) === win) this.popups.delete(owner);
        }, { once: true });
      }, { once: true });
      win.focus();
    }
    open(owner, windowed) {
      if (this.pending.has(owner)) return;
      const popup = this.popups.get(owner);
      if (popup && !popup.closed) {
        popup.focus();
        return;
      }
      if (windowed && !this.tabs.has(owner)) this.showPopup(owner);
      else this.tabs.open(owner);
    }
    move(source, navigation) {
      const owner = this.owner(source);
      if (!owner || owner.closed || this.pending.has(owner)) return;
      const windowed = this.popups.get(owner) !== source;
      if (windowed && !this.tabs.has(owner)) throw Error("Workspace tab unavailable");
      const timer = owner.setTimeout(() => this.cancel(owner), 12e3);
      this.pending.set(owner, { source, windowed, navigation, timer });
      try {
        if (windowed) this.showPopup(owner);
        else this.tabs.open(owner);
      } catch (error) {
        this.cancel(owner);
        throw error;
      }
    }
    transfer(view) {
      const owner = this.owner(view);
      const entry = this.pending.get(owner);
      if (entry && entry.source !== view && entry.windowed === (this.popups.get(owner) === view)) return entry;
    }
    navigation(view) {
      return this.transfer(view)?.navigation;
    }
    // Close the source only after the target has mounted and the preference is durable.
    async ready(view) {
      const entry = this.transfer(view);
      if (!entry) return;
      const owner = this.owner(view);
      owner.clearTimeout(entry.timer);
      try {
        await this.save(entry.windowed);
        if (this.pending.get(owner) !== entry) return;
        this.pending.delete(owner);
        if (view.closed) return;
        if (entry.windowed) this.tabs.detach(owner);
        else if (!entry.source.closed) entry.source.close();
        view.focus();
      } catch (error) {
        this.log(error);
        this.cancel(owner);
        if (!entry.source.closed) entry.source.alert(String(error));
      }
    }
    cancel(owner) {
      const entry = this.pending.get(owner);
      if (!entry) return;
      this.pending.delete(owner);
      owner.clearTimeout(entry.timer);
      if (entry.windowed) this.popups.get(owner)?.close();
      else this.tabs.detach(owner);
      if (!entry.source.closed) entry.source.focus();
    }
    detach(owner) {
      const entry = this.pending.get(owner);
      if (entry) owner.clearTimeout(entry.timer);
      this.pending.delete(owner);
      this.tabs.detach(owner);
      const popup = this.popups.get(owner);
      this.popups.delete(owner);
      if (popup && !popup.closed) popup.close();
    }
    closeAll() {
      for (const owner of /* @__PURE__ */ new Set([...this.pending.keys(), ...this.popups.keys()])) this.detach(owner);
      this.tabs.closeAll();
    }
  };

  // src/workbench/ui.ts
  function day(d = /* @__PURE__ */ new Date()) {
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }

  // src/host/quick-todo.ts
  var quickStyle = `
.tf-reading .tf-quick {display:grid;gap:8px}
.tf-reading .tf-quick .tf-launch {color:var(--accent);background:var(--wash);border-color:transparent;font-weight:500}
.tf-reading .tf-quick form {margin:0;display:grid;gap:9px}
.tf-reading .tf-quick label {display:grid;gap:5px;font-weight:600}
.tf-reading .tf-quick input {width:100%;font-weight:400;background:color-mix(in srgb,Canvas 50%,transparent)}
.tf-reading .tf-quick input[type=date] {flex:1 1 132px;width:0;min-width:124px}
.tf-reading .tf-quick .tf-row {justify-content:flex-end}
.tf-reading .tf-quick .tf-sub:empty {display:none}
`;
  function quickTodo(doc, api, tr2, signal) {
    function make(tag, cls = "", text = "") {
      const node = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
      node.className = cls;
      node.textContent = text;
      return node;
    }
    const box = make("div", "tf-quick");
    const launch2 = make("button", "tf-launch", tr2("＋ 新建待办", "＋ New to-do"));
    launch2.type = "button";
    const status = make("div", "tf-sub");
    status.setAttribute("role", "status");
    box.append(launch2, status);
    launch2.addEventListener("click", () => {
      if (launch2.hidden) return;
      launch2.hidden = true;
      status.textContent = "";
      const form = make("form");
      const label = make("label", "", tr2("新建待办", "New to-do"));
      const name = make("input");
      name.type = "text";
      name.placeholder = tr2("记下要做的事…", "What needs doing?");
      name.dataset.tfControl = "todo-title";
      label.append(name);
      const actions = make("div", "tf-row");
      const date = make("input");
      date.type = "date";
      date.value = day();
      date.dataset.tfControl = "todo-date";
      date.setAttribute("aria-label", tr2("计划日期", "Plan date"));
      const cancel = make("button", "tf-quiet", tr2("取消", "Cancel"));
      cancel.type = "button";
      const save = make("button", "tf-primary", tr2("保存", "Save"));
      save.type = "submit";
      const finish = (message = "") => {
        form.remove();
        launch2.hidden = false;
        launch2.focus({ preventScroll: true });
        status.className = "tf-sub";
        status.textContent = message;
      };
      const submit = async () => {
        if (save.disabled || signal.aborted || !form.isConnected) return;
        const title2 = name.value.trim(), planned = date.value;
        status.className = "tf-risk";
        if (!title2) {
          status.textContent = tr2("请输入待办事项", "Enter a to-do");
          name.focus();
          return;
        }
        if (!date.reportValidity()) return;
        status.textContent = "";
        name.disabled = date.disabled = cancel.disabled = save.disabled = true;
        try {
          await api.dispatch({ type: "todo", title: title2, planned });
          if (!signal.aborted) finish(!planned ? tr2("已添加到全部任务", "Added to All tasks") : planned === day() ? tr2("已添加到今日工作", "Added to Today") : tr2("已安排至 ", "Planned for ") + planned);
        } catch (error) {
          if (signal.aborted) return;
          name.disabled = date.disabled = cancel.disabled = save.disabled = false;
          status.textContent = String(error);
          name.focus();
        }
      };
      cancel.onclick = () => finish();
      form.onsubmit = (e) => {
        e.preventDefault();
        void submit();
      };
      form.onkeydown = (e) => {
        e.stopPropagation();
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape") {
          e.preventDefault();
          if (!save.disabled) finish();
        }
        if (e.key === "Enter" && e.target === name) {
          e.preventDefault();
          if (!e.repeat) void submit();
        }
      };
      actions.append(date, cancel, save);
      form.append(label, actions);
      box.insertBefore(form, status);
      name.focus();
    }, { signal });
    return box;
  }

  // src/host/section.ts
  var ns = "http://www.w3.org/1999/xhtml";
  var pageSize = 8;
  var theme = `
${quickStyle}
.tf-reading {
  --ink:var(--fill-primary,#253643); --muted:var(--fill-secondary,#596979);
  --accent:#295dc7; --active:#2e62d4; --alert:#a04d17;
  --line:color-mix(in srgb,var(--ink) 14%,transparent);
  --wash:color-mix(in srgb,var(--accent) 8%,transparent);
  display:grid; min-width:0; gap:12px; padding:6px 1px; container-type:inline-size;
  font:14px/1.6 system-ui,"Microsoft YaHei UI",sans-serif; color:var(--ink); overflow-wrap:anywhere;
}
@media(prefers-color-scheme:dark){
  .tf-reading {--ink:var(--fill-primary,#e0e8ee);--muted:var(--fill-secondary,#b2c0cd);
    --accent:#92baff;--alert:#ffb778;--active:#2e62d4;}
}
.tf-reading * {box-sizing:border-box;min-width:0}
.tf-reading .tf-row {display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.tf-reading .tf-metrics {display:grid;grid-template-columns:1fr auto;align-items:center;gap:3px 10px}
.tf-reading .tf-total {font-size:20px;font-weight:600;letter-spacing:.02em}
.tf-reading .tf-counter {text-align:right;font-size:16px;font-weight:600}
.tf-reading .tf-time,.tf-reading .tf-total,.tf-reading .tf-counter{font-variant-numeric:tabular-nums}
.tf-reading .tf-sub {font-size:13px;color:var(--muted)}
.tf-reading .tf-grow {flex:1 1 auto}
.tf-reading .tf-name {flex:1 1 86px;font-size:14px;font-weight:600}
.tf-reading .tf-task {display:grid;gap:11px;padding:12px;border:1px solid var(--line);border-radius:10px}
.tf-reading .tf-running {border-color:color-mix(in srgb,var(--accent) 42%,transparent);background:var(--wash)}
.tf-reading .tf-list {display:grid;gap:8px}
.tf-reading .tf-stage {padding:2px 7px;font-size:13px;font-weight:500;color:var(--accent);background:var(--wash);border-radius:6px}
.tf-reading .tf-task-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;line-height:1.55}
.tf-reading .tf-time {color:var(--accent);font-weight:600}
.tf-reading .tf-risk {color:var(--alert)}
.tf-reading :is(button,input,select) {
  font:inherit;color:inherit;max-width:100%;min-height:32px;border-radius:7px;
  margin:0;padding:4px 8px;border:1px solid var(--line);background:transparent
}
.tf-reading button {appearance:none;cursor:pointer;white-space:normal}
.tf-reading button:hover:not(:disabled){border-color:var(--accent);background:var(--wash);color:var(--accent)}
.tf-reading button:active:not(:disabled){transform:translateY(1px)}
.tf-reading button:disabled{opacity:.65;cursor:default}
.tf-reading button.tf-primary{color:white;border-color:var(--active);background:var(--active);padding-inline:13px}
.tf-reading button.tf-primary:hover:not(:disabled){background:#214da9;color:white}
.tf-reading button.tf-quiet{border-color:transparent;color:var(--accent);padding:4px 5px}
.tf-reading :is(button,input,select,summary):focus-visible {outline:2px solid var(--accent);outline-offset:1px}
.tf-reading select{flex:1 1 114px}
.tf-reading select option{background:Canvas;color:CanvasText}
.tf-reading input[type=search]{width:100%;margin-top:8px}
.tf-reading details,.tf-reading .tf-footer{border-top:1px solid var(--line);padding-top:9px}
.tf-reading summary{cursor:pointer;font-weight:600}
.tf-reading .tf-footer button{flex:1 1 85px;color:var(--muted)}
.tf-reading .tf-result{width:100%;border:0;border-radius:5px;text-align:start;display:grid;gap:5px;padding:9px 4px}
.tf-reading .tf-result+.tf-result{border-top:1px solid var(--line)}
.tf-reading .tf-excerpt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.tf-reading .tf-pages{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:5px}
.tf-reading [hidden]{display:none!important}
@container (width < 310px){
 .tf-reading .tf-actions button{flex:1 1 41%}
}
@container (width < 235px){
 .tf-reading .tf-task{padding:9px}
 .tf-reading .tf-row{gap:5px}
 .tf-reading .tf-total{font-size:17px}
}
`;
  var pad = (n) => String(n).padStart(2, "0");
  function localDay() {
    const d = /* @__PURE__ */ new Date();
    return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
  }
  function clock(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1e3));
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(":");
  }
  function registerSection(z, api, icon2) {
    const zh = String(z.locale ?? "").startsWith("zh");
    const tr2 = (cn2, en) => zh ? cn2 : en;
    const labels3 = { todo: tr2("待读", "To read"), skim: tr2("泛读", "Skimming"), deep: tr2("精读", "In depth"), done: tr2("完成", "Done") };
    const views = /* @__PURE__ */ new Map();
    const drafts = /* @__PURE__ */ new WeakMap();
    function ensureHeader(body) {
      const section = body.closest("collapsible-section");
      if (section && !section.getAttribute("label")?.trim()) {
        section.setAttribute("label", tr2("研读任务", "Reading tasks"));
      }
    }
    function dispose({ body }) {
      views.get(body)?.();
      views.delete(body);
    }
    function render(p) {
      ensureHeader(p.body);
      dispose(p);
      const { body } = p, item = p.item?.topLevelItem || p.item;
      body.replaceChildren();
      if (!item?.isRegularItem?.() || item.deleted) return;
      const paper = serializePaper(item);
      const doc = body.ownerDocument;
      const w = doc.defaultView;
      const saved = drafts.get(body);
      const draft = saved?.paperId === paper.id ? saved : { paperId: paper.id, selected: "", query: "", expanded: false, page: 0 };
      drafts.set(body, draft);
      const lifetime = new w.AbortController();
      const quick = quickTodo(doc, api, tr2, lifetime.signal);
      let frame = new w.AbortController();
      let signature = "";
      let globalFocus = null;
      function el(parent, tag, text = "", cls = "") {
        const n = doc.createElementNS(ns, tag);
        n.textContent = text;
        if (cls) n.className = cls;
        parent.append(n);
        return n;
      }
      function paint(s) {
        if (lifetime.signal.aborted) return;
        globalFocus = s.focus;
        const tasks = s.tasks.filter((t) => t.paperId === paper.id);
        const results = s.results.filter((r) => r.paperId === paper.id);
        const focus = s.focus && tasks.some((t) => t.id === s.focus?.taskId) ? s.focus : null;
        const today = localDay();
        const next = JSON.stringify([tasks, results, s.projects, focus, today]);
        if (signature === next) return;
        signature = next;
        const previous = doc.activeElement;
        const focused = previous && body.contains(previous) ? previous.dataset.tfControl : void 0;
        const cursor = focused === "search" || focused === "todo-title" ? previous?.selectionStart : null;
        const end = focused === "search" || focused === "todo-title" ? previous?.selectionEnd : null;
        frame.abort();
        frame = new w.AbortController();
        const { signal } = frame;
        body.replaceChildren();
        const box = el(body, "div", "", "tf-reading");
        el(box, "style", theme);
        const status = el(box, "div", "", "tf-risk");
        status.hidden = true;
        status.setAttribute("role", "status");
        const button = (parent, text, fn, cls = "", key = "") => {
          const btn = el(parent, "button", text, cls);
          btn.type = "button";
          if (key) btn.dataset.tfControl = key;
          btn.addEventListener("click", async () => {
            btn.disabled = true;
            status.hidden = true;
            try {
              await fn();
            } catch (e) {
              if (lifetime.signal.aborted) return;
              const feedback = signal.aborted ? body.querySelector(".tf-reading > .tf-risk") : status;
              if (feedback) {
                feedback.hidden = false;
                feedback.textContent = taskError(e, zh);
              }
            } finally {
              if (!signal.aborted) btn.disabled = false;
            }
          }, { signal });
          return btn;
        };
        const row = (parent, extra = "") => el(parent, "div", "", "tf-row " + extra);
        const metrics = el(box, "div", "", "tf-metrics");
        el(metrics, "span", tr2("累计研读", "Reading time"), "tf-sub");
        el(metrics, "span", tr2("已完成", "Completed"), "tf-sub");
        const total = el(metrics, "strong", "", "tf-total");
        const done = tasks.filter((t) => t.stage === "done").length;
        el(metrics, "strong", done + " / " + tasks.length, "tf-counter");
        const elapsed = tasks.reduce((n, t) => n + t.elapsed, 0);
        const projectNames = new Map(s.projects.map((x) => [x.id, x.name]));
        const unassigned = tr2("未分组", "Unassigned");
        const names = new Map(tasks.map((t) => [t.id, projectNames.get(t.projectId) || unassigned]));
        const list = el(box, "div", "", "tf-list");
        if (!tasks.length) el(list, "span", tr2("选择项目，为这篇文献安排研读。", "Choose a project to start reading."), "tf-sub");
        const clocks = /* @__PURE__ */ new Map();
        p.setSectionSummary?.(tasks.length + " " + tr2("项任务", "tasks"));
        for (const t of tasks) {
          const running = focus?.taskId === t.id;
          const card = el(list, "div", "", "tf-task" + (running ? " tf-running" : ""));
          const head = row(card);
          el(head, "strong", names.get(t.id), "tf-name");
          el(head, "span", labels3[t.stage], "tf-stage");
          const title2 = el(card, "span", t.title, "tf-task-title");
          title2.title = t.title;
          const meta = row(card);
          const timer2 = el(meta, "span", clock(t.elapsed), running ? "tf-time" : "tf-sub");
          timer2.setAttribute("aria-label", tr2("任务研读时长", "Task reading time"));
          clocks.set(t.id, timer2);
          const overdue = !!t.due && t.due < today && t.stage !== "done";
          if (t.due) el(meta, "span", (overdue ? tr2("已逾期 · ", "Overdue · ") : tr2("截止 ", "Due ")) + t.due, overdue ? "tf-risk" : "tf-sub");
          const actions = row(card, "tf-actions");
          if (t.stage !== "done") {
            button(actions, running ? tr2("暂停", "Pause") : tr2("专注", "Focus"), () => api.dispatch(focusAction({ focus: globalFocus }, { type: running ? "stop" : "start", id: t.id })), "tf-primary", "focus-" + t.id);
            const planned = !!t.planned && t.planned <= today;
            const add = button(
              actions,
              planned ? tr2("已在今日", "In My Day") : tr2("加入今天", "Add to My Day"),
              () => api.dispatch(taskAction(t, { planned: localDay() })),
              "",
              "today-" + t.id
            );
            add.disabled = planned;
            if (t.stage !== "deep") button(actions, labels3.deep, () => api.dispatch(taskAction(t, { stage: "deep" })), "tf-quiet");
            button(actions, labels3.done, () => api.dispatch(taskAction(t, { stage: "done" })), "tf-quiet");
          } else button(actions, tr2("重新研读", "Reopen"), () => api.dispatch(taskAction(t, { stage: t.steps.length ? "deep" : "skim" })), "tf-quiet");
        }
        const active = tasks.find((t) => t.id === focus?.taskId);
        function tick() {
          if (localDay() !== today) {
            paint(api.snapshot());
            return;
          }
          const live = focus ? Math.max(0, Date.now() - focus.since) : 0;
          total.textContent = clock(elapsed + live);
          if (active) clocks.get(active.id).textContent = clock(active.elapsed + live);
        }
        tick();
        const timer = w.setInterval(tick, focus ? 1e3 : 6e4);
        signal.addEventListener("abort", () => w.clearInterval(timer), { once: true });
        const occupied = new Set(tasks.map((t) => t.projectId));
        const choices = [{ id: "", name: unassigned }, ...s.projects].filter((x) => !occupied.has(x.id));
        if (choices.length) {
          const add = row(box);
          const select = el(add, "select");
          select.dataset.tfControl = "project";
          select.setAttribute("aria-label", tr2("科研项目", "Project"));
          for (const x of choices) el(select, "option", x.name).value = x.id;
          if (choices.some((x) => x.id === draft.selected)) select.value = draft.selected;
          draft.selected = select.value;
          select.addEventListener("change", () => {
            draft.selected = select.value;
          }, { signal });
          button(add, tr2("加入研读", "Add task"), () => api.dispatch({ type: "create", paper, projectId: select.value, title: paper.title }), tasks.length ? "" : "tf-primary");
        }
        if (results.length) {
          const detail = el(box, "details");
          el(detail, "summary", tr2("批注与笔记", "Annotations and notes") + " · " + results.length);
          let built = false;
          const expand = () => {
            draft.expanded = detail.open;
            if (!draft.expanded || built) return;
            built = true;
            const search = el(detail, "input");
            search.type = "search";
            search.dataset.tfControl = "search";
            search.placeholder = tr2("搜索批注与笔记", "Search notes and annotations");
            search.setAttribute("aria-label", search.placeholder);
            search.value = draft.query;
            const hits = el(detail, "div");
            const pages = el(detail, "div", "", "tf-pages");
            const prev = el(pages, "button", tr2("上一页", "Previous"), "tf-quiet");
            const number = el(pages, "span", "", "tf-sub");
            const more = el(pages, "button", tr2("下一页", "Next"), "tf-quiet");
            prev.type = more.type = "button";
            prev.addEventListener("click", () => {
              draft.page--;
              show();
            }, { signal });
            more.addEventListener("click", () => {
              draft.page++;
              show();
            }, { signal });
            const sorted = results.slice().sort((a, b) => b.createdAt - a.createdAt);
            const show = () => {
              hits.replaceChildren();
              const q = draft.query.trim().toLocaleLowerCase();
              const matches = q ? sorted.filter((r) => r.title.toLocaleLowerCase().includes(q)) : sorted;
              const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
              draft.page = Math.min(last, Math.max(draft.page, 0));
              pages.hidden = !last;
              prev.disabled = draft.page === 0;
              more.disabled = draft.page === last;
              number.textContent = draft.page + 1 + " / " + (last + 1);
              if (!matches.length) el(hits, "div", tr2("未找到匹配的成果", "No matches"), "tf-sub");
              for (const r of matches.slice(draft.page * pageSize, (draft.page + 1) * pageSize)) {
                const link = el(hits, "button", "", "tf-result");
                link.type = "button";
                link.dataset.result = r.id;
                const type2 = r.kind === "note" ? tr2("笔记", "Note") : tr2("批注", "Annotation");
                el(link, "span", type2 + " · " + (names.get(r.taskId || "") || tr2("文献共享", "Shared")), "tf-sub");
                el(link, "span", r.title, "tf-excerpt");
              }
            };
            hits.addEventListener("click", (e) => {
              const id2 = e.target?.closest?.("[data-result]")?.getAttribute("data-result");
              if (id2) api.open(paper.id, id2);
            }, { signal });
            search.addEventListener("input", () => {
              draft.query = search.value;
              draft.page = 0;
              show();
            }, { signal });
            show();
          };
          detail.addEventListener("toggle", expand, { signal });
          if (draft.expanded) {
            detail.open = true;
            expand();
          }
        }
        box.append(quick);
        const footer = row(box, "tf-footer");
        button(footer, tr2("今日工作", "My Day"), () => api.openWindow("main"));
        button(footer, tr2("伴读窗口", "Companion"), () => api.openWindow("companion"));
        if (focused) {
          const replacement = Array.from(box.querySelectorAll("[data-tf-control]")).find((n) => n.dataset.tfControl === focused);
          replacement?.focus({ preventScroll: true });
          if (replacement && cursor != null) replacement.setSelectionRange(cursor, end ?? cursor);
        }
      }
      paint(api.snapshot());
      const unsubscribe = api.subscribe(paint);
      views.set(body, () => {
        lifetime.abort();
        frame.abort();
        unsubscribe();
      });
      w.addEventListener("unload", () => dispose(p), { once: true, signal: lifetime.signal });
    }
    const id = z.ItemPaneManager.registerSection({
      paneID: "taskflow-research",
      pluginID: "taskflow@groele.org",
      header: { l10nID: "taskflow-research-header", l10nArgs: "{}", icon: icon2 },
      sidenav: { l10nID: "taskflow-research-sidenav", icon: icon2 },
      onInit: ({ body }) => {
        ensureHeader(body);
        const host = body.ownerDocument.defaultView;
        host?.MozXULElement?.insertFTLIfNeeded?.("taskflow.ftl");
      },
      onItemChange: (p) => {
        ensureHeader(p.body);
        dispose(p);
        p.setEnabled?.(!!(p.item?.topLevelItem || p.item)?.isRegularItem?.());
      },
      onRender: render,
      onDestroy: dispose
    });
    return () => {
      for (const fn of views.values()) fn();
      views.clear();
      if (id) z.ItemPaneManager.unregisterSection(id);
    };
  }

  // src/host/runtime.ts
  var base = "chrome://taskflow/content/";
  var icon = base + "icons/taskflow.svg";
  var env = {
    ChromeUtils,
    IOUtils,
    PathUtils,
    dir: Zotero.DataDirectory.dir,
    schedule(callback, delay) {
      const timer = setTimeout(callback, delay);
      return () => clearTimeout(timer);
    },
    reportCacheError: (error) => Zotero.logError(error)
  };
  var cn = String(Zotero.locale || Zotero.getMainWindow()?.navigator.language).startsWith("zh");
  var tr = (zh, en) => cn ? zh : en;
  var log = (err) => Zotero.logError(err);
  function launch() {
    const workspace = new WorkspaceWindows(
      base,
      (owner) => Services.ww.openWindow(
        owner,
        base + "index.html?mode=window",
        "_blank",
        "chrome,dialog=no,all,resizable=yes,minimizable=yes,width=720,height=680",
        { Zotero }
      ),
      (windowed2) => app.dispatch({ type: "layout", windowed: windowed2 }),
      log
    );
    let windowed = false;
    let companion;
    const controls = /* @__PURE__ */ new Map();
    const cleaners = [];
    let stopped = false, store, failed = false;
    let library;
    const warnings = /* @__PURE__ */ new Set();
    let issue = "";
    let conflicts2 = 0;
    function showConflicts(count) {
      const previous = conflicts2;
      conflicts2 = count;
      if (count) notify(tr(
        `有 ${count} 篇合并文献待核对。请检查重复任务或未随文献移入的成果，原记录已保留。`,
        `${count} merged sources need review. Check duplicate tasks or unmoved results. Original records are kept.`
      ));
      else if (previous) notify("");
    }
    function notify(message) {
      issue = message;
      for (const handler of warnings) try {
        handler(message);
      } catch {
        warnings.delete(handler);
      }
    }
    function libraryError() {
      if (!stopped) notify(tr("部分文献操作未完成，请检查原文、笔记和写入权限。", "Some library operations failed. Check sources, note edits and permissions."));
    }
    let ending;
    const db = () => {
      if (!store || stopped) throw new Error("TaskFlow unavailable");
      return store;
    };
    const archive = archives({ Zotero, IOUtils, PathUtils }, version, db, () => failed);
    function openWindow(mode = "main", owner = Zotero.getMainWindow()) {
      if (stopped) return;
      if (!store) {
        Services.prompt.alert(null, "Zotero TaskFlow", failed ? tr("数据库无法打开。请在 TaskFlow 设置中从备份恢复。", "Storage unavailable. Restore a backup in TaskFlow preferences.") : tr("正在加载工作台，请稍候。", "Workspace is loading."));
        return;
      }
      if (mode === "main") {
        try {
          workspace.open(owner, windowed);
        } catch (error) {
          log(error);
          Services.prompt.alert(null, "Zotero TaskFlow", tr("无法打开工作台，请重新打开 Zotero 主窗口。", "Cannot open the workspace. Reopen the Zotero main window."));
        }
        return;
      }
      if (companion && !companion.closed) {
        companion.focus();
        return;
      }
      const win = Services.ww.openWindow(
        owner,
        base + "index.html?mode=companion",
        "TaskFlow_companion",
        "chrome,dialog=no,all,resizable=yes,minimizable=yes,width=420,height=675",
        { Zotero }
      );
      companion = win;
      win.addEventListener("load", () => {
        win.addEventListener("unload", () => {
          if (companion === win) companion = void 0;
        }, { once: true });
      }, { once: true });
      win.focus();
    }
    const app = {
      version,
      openWindow,
      archive,
      switchWorkspace: (source, navigation) => workspace.move(source, navigation),
      navigation: (view) => workspace.navigation(view),
      workspaceReady: (view) => {
        void workspace.ready(view);
      },
      snapshot: () => db().snapshot(),
      subscribe: (listener) => db().subscribe(listener),
      async dispatch(cmd) {
        if (cmd.type === "relink") throw Error("Only verified native library relations can relink tasks");
        await db().dispatch(cmd);
        if (cmd.type === "layout") windowed = cmd.windowed;
      },
      onLibraryError(fn) {
        warnings.add(fn);
        fn(issue);
        return () => {
          warnings.delete(fn);
        };
      },
      async refresh() {
        if (!library) throw Error(tr("文献服务暂不可用，请重新启动 Zotero。", "Restart Zotero to reconnect the library."));
        await library.refresh();
        if (!conflicts2) notify("");
      },
      collections: () => library?.collections() ?? [],
      open: (paperId, resultId) => library ? library.open(paperId, resultId) : libraryError(),
      async backup() {
        await db().backup();
        await archive.save();
      },
      unavailable: () => failed,
      async restore() {
        if (!failed || stopped) throw Error("Recovery unavailable");
        failed = false;
        try {
          await restoreStore(env);
          await startData();
        } catch (e) {
          failed = true;
          throw e;
        }
      },
      attach,
      detach,
      shutdown() {
        return ending ??= shutdown();
      }
    };
    function detach(win) {
      workspace.detach(win);
      controls.get(win)?.();
      controls.delete(win);
    }
    function attach(win) {
      if (!win || win.closed || stopped || controls.has(win)) return;
      const doc = win.document;
      win.MozXULElement?.insertFTLIfNeeded?.("taskflow.ftl");
      const controller = new win.AbortController();
      const signal = controller.signal;
      let observer, button;
      const inject = () => {
        const toolbar = doc.getElementById("zotero-items-toolbar") || doc.getElementById("zotero-tb");
        if (!toolbar || signal.aborted || button) return;
        observer?.disconnect();
        button = doc.createXULElement("toolbarbutton");
        button.id = "taskflow-toolbar-button";
        button.setAttribute("image", icon);
        button.setAttribute("class", "zotero-tb-button toolbarbutton-1 chromeclass-toolbar-additional");
        button.setAttribute("label", "Zotero TaskFlow");
        button.setAttribute("tooltiptext", tr("打开工作台", "Open workspace") + " (Ctrl+Alt+T)");
        button.addEventListener("command", () => openWindow("main", win), { signal });
        const boundary = Array.from(toolbar.children).find((node) => node.localName === "toolbarspring" || node.localName === "spacer" && Number(node.getAttribute("flex")) > 0 || node.matches("#zotero-tb-search-spinner,#zotero-tb-search,#zotero-tb-search-textbox,quick-search-textbox,.zotero-search-box"));
        toolbar.insertBefore(button, boundary ?? null);
        const glyph = button.querySelector(".toolbarbutton-icon, image, img");
        if (glyph) Object.assign(glyph.style, { width: "20px", height: "20px", maxWidth: "20px", maxHeight: "20px" });
      };
      controls.set(win, () => {
        controller.abort();
        observer?.disconnect();
        button?.remove();
      });
      win.addEventListener("unload", () => detach(win), { once: true, signal });
      win.addEventListener("keydown", (e) => {
        if (e.ctrlKey && e.altKey && !e.shiftKey && e.code === "KeyT" && !e.repeat) {
          e.preventDefault();
          openWindow("main", win);
        }
      }, { signal });
      inject();
      if (!button) {
        observer = new win.MutationObserver(inject);
        observer.observe(doc.documentElement, { childList: true, subtree: true });
      }
    }
    async function startData() {
      const undo = await archive.pending(env);
      let switched = !!undo;
      let opened;
      try {
        opened = await openStore(env);
      } catch (e) {
        if (!undo) throw e;
        await undo();
        switched = false;
        archive.outcome(false);
        log(e);
        opened = await openStore(env);
      }
      if (switched) archive.outcome(true);
      if (stopped) {
        await opened.close();
        return;
      }
      store = opened;
      archive.start();
      windowed = !!opened.snapshot().settings.windowed;
      try {
        library = connect(Zotero, opened, libraryError, showConflicts);
        try {
          cleaners.push(registerSection(Zotero, app, icon));
        } catch (e) {
          log(e);
        }
      } catch (e) {
        log(e);
        libraryError();
        return;
      }
      await library.refresh().catch(log);
    }
    async function init() {
      await Zotero.uiReadyPromise;
      if (stopped) return;
      for (const win of Zotero.getMainWindows?.() ?? [Zotero.getMainWindow()]) attach(win);
      try {
        const id = await Zotero.PreferencePanes.register({
          pluginID: "taskflow@groele.org",
          id: "taskflow-research-settings",
          src: base + "preferences.xhtml",
          label: "Zotero TaskFlow",
          image: icon,
          scripts: [base + "scripts/preferences.js"],
          stylesheets: [base + "assets/preferences.css"],
          defaultXUL: true
        });
        if (id) cleaners.push(() => Zotero.PreferencePanes.unregister(id));
      } catch (e) {
        log(e);
      }
      if (stopped) return;
      try {
        await startData();
      } catch (e) {
        failed = true;
        log(e);
      }
    }
    async function shutdown() {
      stopped = true;
      await app.ready?.catch(log);
      await archive.stop();
      workspace.closeAll();
      if (companion && !companion.closed) companion.close();
      companion = void 0;
      for (const win of controls.keys()) detach(win);
      for (const clean of cleaners.splice(0)) try {
        clean();
      } catch (e) {
        log(e);
      }
      warnings.clear();
      try {
        await library?.dispose();
      } catch (e) {
        log(e);
      }
      await store?.close().catch(log);
      if (Zotero.TaskFlow === app) delete Zotero.TaskFlow;
    }
    Zotero.TaskFlow = app;
    app.ready = init().catch((e) => {
      failed = true;
      log(e);
    });
  }
  launch();
})();
