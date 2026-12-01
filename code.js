// CoffeeFlow — ИНТЕРАКТИВНЫЙ ПРОТОТИП (версия 2)
// Запуск: Figma → Plugins → Development → Import plugin from manifest… → manifest.json
// Затем: Plugins → Development → «CoffeeFlow — макеты экранов».
// Плагин создаёт новую страницу «CoffeeFlow — прототип», рисует экраны и оверлеи,
// заводит переменные состояния и подключает к ним клики. Для проверки нажмите ▶ Present.
//
// Что умеет эта версия:
//  • Заказ: в чек можно добавлять несколько позиций, модификаторы меняют цену,
//    позиции удаляются крестиком, «Оплатить» открывает окно с суммой и кнопкой «Вывести чек».
//  • Склад: заявку можно составить самому (−/+ по каждой позиции), отправить, затем принять поставку.
//  • Персонал: клик по смене открывает редактор (тип смены, время начала/конца, выходной),
//    стрелки ‹ › переключают недели, у каждой недели свой график.

(async () => {
  await Promise.all([
    figma.loadFontAsync({ family: "Inter", style: "Regular" }),
    figma.loadFontAsync({ family: "Inter", style: "Medium" }),
    figma.loadFontAsync({ family: "Inter", style: "Bold" }),
  ]);

  const page = figma.createPage();
  page.name = "CoffeeFlow — прототип";
  await figma.setCurrentPageAsync(page);

  // =====================================================
  // Вспомогательные функции (координаты — относительно родителя)
  // =====================================================
  function hex(h) {
    const n = parseInt(h.slice(1), 16);
    return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  }
  function solid(h) {
    return [{ type: "SOLID", color: hex(h) }];
  }
  function rect(p, x, y, w, h, fill, o) {
    o = o || {};
    const r = figma.createRectangle();
    r.resize(w, h);
    r.fills = fill ? solid(fill) : [];
    if (o.radius) r.cornerRadius = o.radius;
    if (o.stroke) {
      r.strokes = solid(o.stroke);
      r.strokeWeight = o.sw || 1;
    }
    p.appendChild(r);
    r.x = x;
    r.y = y;
    return r;
  }
  function circle(p, x, y, d, fill, o) {
    o = o || {};
    const e = figma.createEllipse();
    e.resize(d, d);
    e.fills = fill ? solid(fill) : [];
    if (o.stroke) {
      e.strokes = solid(o.stroke);
      e.strokeWeight = o.sw || 1;
    }
    p.appendChild(e);
    e.x = x;
    e.y = y;
    return e;
  }
  function text(p, x, y, s, size, style, color, o) {
    o = o || {};
    const t = figma.createText();
    t.fontName = { family: "Inter", style: style || "Regular" };
    t.characters = s;
    t.fontSize = size;
    t.fills = solid(color || "#212121");
    if (o.h) {
      t.textAutoResize = "NONE";
      t.resize(o.w || 200, o.h);
    } else if (o.w) {
      t.textAutoResize = "HEIGHT";
      t.resize(o.w, t.height);
    }
    if (o.align) t.textAlignHorizontal = o.align;
    p.appendChild(t);
    t.x = x;
    t.y = y;
    return t;
  }
  // Прозрачный контейнер-фрейм: именно на таком фрейме висит клик
  function box(p, x, y, w, h, name) {
    const f = figma.createFrame();
    f.name = name || "Box";
    f.resize(w, h);
    f.fills = [];
    f.clipsContent = false;
    p.appendChild(f);
    f.x = x;
    f.y = y;
    return f;
  }
  // Вертикальный авто-лэйаут: скрытые (visible = false) дети не занимают места
  function stack(p, x, y, w, gap, name) {
    const f = figma.createFrame();
    f.name = name || "Stack";
    f.resize(w, 10);
    f.fills = [];
    f.clipsContent = false;
    f.layoutMode = "VERTICAL";
    f.primaryAxisSizingMode = "AUTO";
    f.counterAxisSizingMode = "FIXED";
    f.itemSpacing = gap;
    p.appendChild(f);
    f.x = x;
    f.y = y;
    return f;
  }
  function centered(p, w, h, label, size, style, color) {
    const t = text(p, 4, 0, label, size, style, color, { w: w - 8, align: "CENTER" });
    t.y = (h - t.height) / 2;
    return t;
  }
  function button(p, x, y, w, h, label, fill, tc, size, o) {
    o = o || {};
    const f = box(p, x, y, w, h, "Button / " + label.replace(/\n/g, " "));
    rect(f, 0, 0, w, h, fill, { radius: o.radius || 10, stroke: o.stroke, sw: o.sw });
    const t = centered(f, w, h, label, size, "Bold", tc);
    return { f: f, t: t };
  }
  function cell(f, x, rowY, rowH, w, s, size, style, color, align) {
    const t = text(f, x, rowY, s, size, style || "Regular", color || "#212121", {
      w: w,
      align: align || "LEFT",
    });
    t.y = rowY + (rowH - t.height) / 2;
    return t;
  }
  function makeFrame(name, index) {
    const f = figma.createFrame();
    f.name = name;
    f.resize(1280, 800);
    f.x = index * 1360;
    f.y = 0;
    f.fills = solid("#F6F1EB");
    f.clipsContent = true;
    figma.currentPage.appendChild(f);
    return f;
  }

  // =====================================================
  // Переменные состояния
  // =====================================================
  const col = figma.variables.createVariableCollection("CoffeeFlow — состояние прототипа");
  const MODE = col.defaultModeId;
  const V = {};
  const INIT = {};
  function def(key, type, init) {
    const v = figma.variables.createVariable(key, col, type);
    v.setValueForMode(MODE, init);
    V[key] = v;
    INIT[key] = init;
    return v;
  }
  function bool(key, init) {
    return V[key] || def(key, "BOOLEAN", init);
  }
  function str(key, init) {
    return V[key] || def(key, "STRING", init);
  }
  function num(key, init) {
    return V[key] || def(key, "FLOAT", init);
  }
  function colr(key, h) {
    return V[key] || def(key, "COLOR", Object.assign(hex(h), { a: 1 }));
  }
  let bindErrors = 0;
  function bindVisible(node, key) {
    node.visible = INIT[key];
    try {
      node.setBoundVariable("visible", V[key]);
    } catch (e) {
      bindErrors++;
      console.error("bindVisible " + key, e);
    }
  }
  function bindText(node, key) {
    try {
      node.setBoundVariable("characters", V[key]);
    } catch (e) {
      bindErrors++;
      console.error("bindText " + key, e);
    }
  }
  function bindFill(node, key) {
    try {
      node.fills = [figma.variables.setBoundVariableForPaint(node.fills[0], "color", V[key])];
    } catch (e) {
      bindErrors++;
      console.error("bindFill " + key, e);
    }
  }

  // Деньги: в копейках → « 12,50» (ведущий пробел нужен, чтобы строка всегда начиналась со строки)
  function jm(kop, prefix) {
    prefix = prefix === undefined ? " " : prefix;
    const r = Math.floor(kop / 100);
    const k = kop % 100;
    return prefix + r + "," + (k < 10 ? "0" : "") + k;
  }
  function jn(n) {
    return " " + String(n);
  }
  function fmtC(c) {
    return (c / 100).toFixed(2).replace(".", ",");
  }

  // служебные переменные
  num("probe", 0);
  num("tmp/R", 0);
  num("tmp/K", 0);
  str("tmp/h1", "");
  str("tmp/h2", "");

  // =====================================================
  // ДАННЫЕ: меню
  // =====================================================
  const MENU = {
    coffee: {
      key: "orderCoffee", label: "Кофе", color: "#8D6E63", frame: "Заказ — Кофе",
      items: [
        ["Эспрессо", 350], ["Американо", 450], ["Капучино", 650],
        ["Латте", 700], ["Флэт уайт", 750], ["Какао", 600],
        ["Раф", 800], ["Мокко", 750], ["Горячий шоколад", 650],
        ["Айс-кофе", 700], ["Глясе", 800], ["Эспрессо-тоник", 750],
      ],
      groups: [
        { key: "vol", title: "ОБЪЁМ", labels: ["0,2 л", "0,3 л", "0,4 л"], prices: [0, 0, 0],
          descs: ["0,2 л", "0,3 л", "0,4 л"], sel: 1, y: 176, h: 48, first: true },
        { key: "milk", title: "ВИД МОЛОКА", labels: ["Обычное", "Миндальное\n+1,00 BYN", "Овсяное\n+1,00 BYN"],
          prices: [0, 100, 100], descs: ["", " · миндальное", " · овсяное"], sel: 0, y: 272, h: 56 },
        { key: "syrup", title: "СИРОП", labels: ["Без сиропа", "Карамель\n+0,80 BYN", "Ваниль\n+0,80 BYN"],
          prices: [0, 80, 80], descs: ["", " · карамель", " · ваниль"], sel: 0, y: 376, h: 56 },
        { key: "extra", title: "ДОБАВКИ", labels: ["Доп. эспрессо\n+1,50 BYN", "Сливки\n+1,00 BYN"],
          prices: [150, 100], descs: [" · доп. эспрессо", " · сливки"], sel: -1, y: 480, h: 56, multi: true },
      ],
    },
    tea: {
      key: "orderTea", label: "Чай", color: "#7CB342", frame: "Заказ — Чай",
      items: [
        ["Чёрный чай", 350], ["Зелёный чай", 350], ["Масала чай", 600],
        ["Матча-латте", 850], ["Облепиховый чай", 650], ["Имбирный чай", 550],
      ],
      groups: [
        { key: "vol", title: "ОБЪЁМ", labels: ["0,2 л", "0,3 л", "0,4 л"], prices: [0, 0, 0],
          descs: ["0,2 л", "0,3 л", "0,4 л"], sel: 1, y: 176, h: 48, first: true },
        { key: "teaAdd", title: "ДОБАВКА", labels: ["Без добавок", "Лимон", "Мёд"], prices: [0, 0, 0],
          descs: ["", " · лимон", " · мёд"], sel: 0, y: 272, h: 48 },
        { key: "sugar", title: "САХАР", labels: ["Без сахара", "1 ложка", "2 ложки"], prices: [0, 0, 0],
          descs: ["", " · сахар 1 л.", " · сахар 2 л."], sel: 0, y: 368, h: 48 },
        { key: "ice", title: "ПОДАЧА", labels: ["Горячий", "Со льдом"], prices: [0, 0],
          descs: ["", " · со льдом"], sel: 0, y: 464, h: 48 },
      ],
    },
    dessert: {
      key: "orderDessert", label: "Десерты", color: "#EC8FA8", frame: "Заказ — Десерты",
      items: [
        ["Круассан", 420], ["Чизкейк", 750], ["Брауни", 550],
        ["Маффин", 480], ["Эклер", 520], ["Тирамису", 800], ["Медовик", 650],
      ],
      groups: [
        { key: "heat", title: "ПОДОГРЕВ", labels: ["Без подогрева", "Подогреть"], prices: [0, 0],
          descs: ["", " · подогреть"], sel: 0, y: 176, h: 48 },
        { key: "pack", title: "УПАКОВКА", labels: ["В зале", "С собой"], prices: [0, 0],
          descs: ["В зале", "С собой"], sel: 0, y: 272, h: 48, first: true },
        { key: "extraD", title: "ДОБАВКИ", labels: ["Шарик мороженого\n+1,50 BYN", "Соус\n+0,50 BYN"],
          prices: [150, 50], descs: [" · мороженое", " · соус"], sel: -1, y: 368, h: 56, multi: true },
      ],
    },
  };
  const CATS = ["coffee", "tea", "dessert"];
  const NSLOT = 6;

  // =====================================================
  // ПЕРЕМЕННЫЕ: заказ
  // =====================================================
  const ALL_TILES = [];
  CATS.forEach(function (c) {
    MENU[c].items.forEach(function (it) {
      ALL_TILES.push(it[0]);
      bool("tile/" + it[0], it[0] === "Капучино");
    });
  });
  function hasPrice(g) {
    return g.prices.some(function (p) { return p > 0; });
  }
  function groupVars(g) {
    g.labels.forEach(function (_, i) {
      bool("chip/" + g.key + "/" + i, g.multi ? false : i === g.sel);
    });
    if (g.multi) {
      g.labels.forEach(function (_, i) {
        num("m/" + g.key + "/" + i, 0);
        str("d/" + g.key + "/" + i, "");
      });
    } else {
      if (hasPrice(g)) num("m/" + g.key, g.prices[g.sel]);
      str("d/" + g.key, g.descs[g.sel]);
    }
  }
  CATS.forEach(function (c) { MENU[c].groups.forEach(groupVars); });

  str("order/panelTitle", "Капучино — параметры");
  str("order/guestLine", "Гость: +375 29 123-45-67   ·   Серебряный   ·   Бонусы: 4,00 BYN   ·   Штампы: 4 из 6");
  str("cur/name", "Капучино");
  num("cur/base", 650);
  num("cur/kop", 650);
  str("cur/priceStr", jm(650));
  str("cur/label", "Цена позиции:" + jm(650) + " BYN");

  // позиции чека
  for (let i = 1; i <= NSLOT; i++) {
    bool("sl/" + i + "/occ", false);
    num("sl/" + i + "/q", 0);
    num("sl/" + i + "/p", 0);
    str("sl/" + i + "/name", " ");
    str("sl/" + i + "/desc", " ");
    str("sl/" + i + "/ps", " ");
  }
  num("ch/no", 128);
  str("ch/title", "Чек № 128");
  num("ch/S", 0);
  num("ch/D", 0);
  num("ch/T", 0);
  num("ch/cnt", 0);
  str("ch/sumStr", jm(0));
  str("ch/discStr", jm(0, "−"));
  str("ch/totStr", jm(0));
  str("ch/pay", "Оплатить 0,00 BYN");
  str("ch/payInfo", "К оплате: 0,00 BYN");
  str("ch/cntStr", "Позиций в чеке: 0");
  bool("ch/has", false);
  bool("ch/empty", true);
  str("ch/msg", " ");
  bool("ch/msgOn", false);

  // =====================================================
  // ПЕРЕМЕННЫЕ: склад
  // =====================================================
  const STK = [
    { n: "Кофе в зёрнах", rem: 4.2, min: 5, rop: 7, rec: 12, unit: "кг", step: 1 },
    { n: "Молоко", rem: 38, min: 30, rop: 49.3, rec: 72, unit: "л", step: 6 },
    { n: "Миндальное молоко", rem: 6, min: 8, rop: 12, rec: 24, unit: "л", step: 6 },
    { n: "Сироп карамельный", rem: 1.8, min: 1, rop: 1.5, rec: 0, unit: "л", step: 1 },
    { n: "Стаканы 0,3 л", rem: 520, min: 300, rop: 450, rec: 0, unit: "шт.", step: 50 },
    { n: "Крышки", rem: 480, min: 300, rop: 450, rec: 0, unit: "шт.", step: 50 },
    { n: "Круассан (заготовка)", rem: 24, min: 10, rop: 16, rec: 0, unit: "шт.", step: 10 },
  ];
  const NO_ORDER = "Нет отправленных заявок. Сначала составьте и отправьте заявку.";
  STK.forEach(function (it, i) {
    const al = it.rem < it.rop;
    num("st/rem/" + i, it.rem);
    str("st/remStr/" + i, jn(it.rem));
    bool("st/alert/" + i, al);
    bool("st/ok/" + i, !al);
    num("st/flag/" + i, al ? 1 : 0);
    num("st/pend/" + i, 0);
    num("st/req/" + i, 0);
    str("st/reqStr/" + i, jn(0));
    num("st/pos/" + i, 0);
  });
  const alertsInit = STK.filter(function (it) { return it.rem < it.rop; }).length;
  num("st/cnt", alertsInit);
  str("st/cntStr", "Ниже точки перезаказа: " + alertsInit);
  bool("st/pillRed", alertsInit > 0);
  bool("st/pillGreen", alertsInit === 0);
  bool("st/banner", false);
  str("st/msg", " ");
  bool("st/hasOrder", false);
  str("st/pendList", NO_ORDER);
  num("st/reqNo", 17);
  str("st/reqHead", "Заявка № 17 · черновик");
  num("st/rcnt", 0);
  str("st/rcntStr", "Позиций в заявке: 0");
  str("st/reqMsg", " ");
  bool("st/reqMsgOn", false);

  // =====================================================
  // ПЕРЕМЕННЫЕ: график
  // =====================================================
  const COL = { M: "#FFE0B2", D: "#C8E6C9", E: "#BBDEFB", O: "#F3EEE9" };
  const PRESETS = [
    { a: 7, b: 15, label: "07:00–15:00", color: COL.M, btn: "Утро\n07–15" },
    { a: 11, b: 19, label: "11:00–19:00", color: COL.D, btn: "День\n11–19" },
    { a: 15, b: 22, label: "15:00–22:00", color: COL.E, btn: "Вечер\n15–22" },
    { a: 0, b: 0, label: "+ смена", color: COL.O, btn: "Выходной" },
  ];
  const PR = { M: PRESETS[0], D: PRESETS[1], E: PRESETS[2], O: PRESETS[3] };
  const WEEKS = ["9–15 ноября", "16–22 ноября", "23–29 ноября", "30 ноября – 6 декабря"];
  const DNAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const BASE = [
    ["Анна К.", ["M", "M", "M", "O", "M", "O", "O"]],
    ["Михаил Ч.", ["D", "D", "O", "D", "O", "D", "O"]],
    ["Елена Д.", ["O", "E", "E", "M", "O", "M", "M"]],
    ["Иван В.", ["M", "O", "D", "E", "M", "O", "O"]],
    ["Алексей М.", ["O", "O", "E", "O", "D", "D", "D"]],
  ];
  const WSHIFT = { 0: 1, 1: 0, 2: -1, 3: -2 };
  function rot(arr, k) {
    return arr.map(function (_, i) { return arr[(((i - k) % 7) + 7) % 7]; });
  }
  function dayLabel(w, d) {
    const dt = new Date(2026, 10, 9 + 7 * w + d);
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    return DNAMES[d] + " " + dd + "." + mm;
  }
  function ck(w, s, d, f) {
    return "sc/" + w + "/" + s + "/" + d + "/" + f;
  }
  const SCHED = []; // SCHED[w][s][d] = preset
  for (let w = 0; w < 4; w++) {
    SCHED[w] = [];
    BASE.forEach(function (st, s) {
      const row = rot(st[1], WSHIFT[w]).map(function (k) { return PR[k]; });
      SCHED[w][s] = row;
      row.forEach(function (p, d) {
        num(ck(w, s, d, "a"), p.a);
        num(ck(w, s, d, "b"), p.b);
        str(ck(w, s, d, "t"), p.label);
        colr(ck(w, s, d, "c"), p.color);
      });
    });
    bool("sched/w" + w, w === 1);
  }
  str("sched/weekLabel", "Неделя " + WEEKS[1]);
  bool("sched/banner", false);
  str("sched/msg", " ");
  // черновик редактора смены
  num("edit/idx", 0);
  num("edit/a", 7);
  num("edit/b", 15);
  str("edit/label", "07:00–15:00");
  colr("edit/color", COL.M);
  str("edit/who", "Анна К.");
  str("edit/when", "Пн 16.11");
  bool("edit/on", true);

  // =====================================================
  // ПЕРЕМЕННЫЕ: клиент
  // =====================================================
  str("client/name", "Алексей П.");
  str("client/bonus", "4,00 BYN");
  bool("client/banner", false);
  str("client/msg", "Списано 4,00 BYN бонусов");

  // =====================================================
  // Конструкторы данных для действий прототипа (переменные, выражения, условия)
  // =====================================================
  let ALIAS_T = "ALIAS";
  const X = {
    n: function (v) { return { type: "FLOAT", resolvedType: "FLOAT", value: v }; },
    b: function (v) { return { type: "BOOLEAN", resolvedType: "BOOLEAN", value: v }; },
    s: function (v) { return { type: "STRING", resolvedType: "STRING", value: v }; },
    c: function (h) { return { type: "COLOR", resolvedType: "COLOR", value: Object.assign(hex(h), { a: 1 }) }; },
    r: function (key) {
      if (!V[key]) throw new Error("нет переменной " + key);
      return { type: ALIAS_T, resolvedType: V[key].resolvedType, value: { type: "VARIABLE_ALIAS", id: V[key].id } };
    },
    e: function (rt, fn, args) {
      return { type: "EXPRESSION", resolvedType: rt, value: { expressionFunction: fn, expressionArguments: args } };
    },
  };
  function N(x) {
    return typeof x === "number" ? X.n(x) : x;
  }
  function add(a, b) { return X.e("FLOAT", "ADDITION", [N(a), N(b)]); }
  function sub(a, b) { return X.e("FLOAT", "SUBTRACTION", [N(a), N(b)]); }
  function mul(a, b) { return X.e("FLOAT", "MULTIPLICATION", [N(a), N(b)]); }
  function div(a, b) { return X.e("FLOAT", "DIVISION", [N(a), N(b)]); }
  function cmp(fn, a, b) { return X.e("BOOLEAN", fn, [N(a), N(b)]); }
  function isT(key, val) { return cmp("EQUALS", X.r(key), X.b(val !== false)); }
  function sumOf(list) { return list.reduce(function (a, b) { return add(a, b); }); }
  // склейка строк: обычная JS-строка = литерал, объект = переменная/выражение
  function cc() {
    const parts = Array.prototype.slice.call(arguments).map(function (x) { return typeof x === "string" ? X.s(x) : x; });
    return parts.reduce(function (a, b) { return X.e("STRING", "ADDITION", [a, b]); });
  }

  // =====================================================
  // Действия прототипа
  // =====================================================
  const S = {}; // все фреймы по ключам
  const A = {
    go: function (frame) {
      return {
        type: "NODE", destinationId: frame.id, navigation: "NAVIGATE",
        transition: { type: "DISSOLVE", easing: { type: "EASE_OUT" }, duration: 0.2 },
        preserveScrollPosition: false,
      };
    },
    open: function (frame) {
      return {
        type: "NODE", destinationId: frame.id, navigation: "OVERLAY",
        transition: { type: "DISSOLVE", easing: { type: "EASE_OUT" }, duration: 0.15 },
      };
    },
    swap: function (frame) {
      return {
        type: "NODE", destinationId: frame.id, navigation: "SWAP",
        transition: { type: "DISSOLVE", easing: { type: "EASE_OUT" }, duration: 0.15 },
      };
    },
    close: function () {
      return { type: "CLOSE" };
    },
  };
  // set("ключ", значение) — значение: примитив или готовые данные X.*
  function set(key, val) {
    const v = V[key];
    if (!v) throw new Error("нет переменной " + key);
    const t = v.resolvedType;
    let data;
    if (val !== null && typeof val === "object" && val.resolvedType) data = val;
    else if (t === "COLOR") data = X.c(val);
    else data = { type: t, resolvedType: t, value: val };
    return { type: "SET_VARIABLE", variableId: v.id, variableValue: data };
  }
  // cond([[условие|null, [действия]], ...]) — if / else if / else
  function cond(blocks) {
    return {
      type: "CONDITIONAL",
      conditionalBlocks: blocks.map(function (b) {
        const o = { actions: b[1] };
        if (b[0]) o.condition = b[0];
        return o;
      }),
    };
  }
  const wires = [];
  function on(node, fn) {
    wires.push({ node: node, fn: fn });
  }

  // деньги: копейки → строка «R,KK» без деления (жадное разложение по степеням двойки)
  function fmtMoney(dst, srcKey, prefix) {
    const acts = [set("tmp/R", 0), set("tmp/K", X.r(srcKey))];
    [6400, 3200, 1600, 800, 400, 200, 100].forEach(function (st) {
      acts.push(cond([[cmp("GREATER_THAN_OR_EQUAL", X.r("tmp/K"), st), [
        set("tmp/K", sub(X.r("tmp/K"), st)),
        set("tmp/R", add(X.r("tmp/R"), st / 100)),
      ]]]));
    });
    acts.push(cond([
      [cmp("LESS_THAN", X.r("tmp/K"), 10), [set(dst, cc(prefix, X.r("tmp/R"), ",0", X.r("tmp/K")))]],
      [null, [set(dst, cc(prefix, X.r("tmp/R"), ",", X.r("tmp/K")))]],
    ]));
    return acts;
  }

  // =====================================================
  // Логика заказа
  // =====================================================
  function selectTile(cg, idx) {
    const it = MENU[cg].items[idx];
    const acts = ALL_TILES.map(function (n) { return set("tile/" + n, n === it[0]); });
    return acts.concat([
      set("cur/name", it[0]),
      set("cur/base", it[1]),
      set("order/panelTitle", it[0] + " — параметры"),
    ]);
  }
  function recomputeCur(cg) {
    const terms = [X.r("cur/base")];
    MENU[cg].groups.forEach(function (g) {
      if (g.multi) {
        g.labels.forEach(function (_, i) { terms.push(X.r("m/" + g.key + "/" + i)); });
      } else if (V["m/" + g.key]) terms.push(X.r("m/" + g.key));
    });
    return [set("cur/kop", sumOf(terms))]
      .concat(fmtMoney("cur/priceStr", "cur/kop", " "))
      .concat([set("cur/label", cc("Цена позиции:", X.r("cur/priceStr"), " BYN"))]);
  }
  function resetMods(cg) {
    let acts = [];
    MENU[cg].groups.forEach(function (g) {
      g.labels.forEach(function (_, i) {
        acts.push(set("chip/" + g.key + "/" + i, g.multi ? false : i === g.sel));
      });
      if (g.multi) {
        g.labels.forEach(function (_, i) {
          acts.push(set("m/" + g.key + "/" + i, 0));
          acts.push(set("d/" + g.key + "/" + i, ""));
        });
      } else {
        if (V["m/" + g.key]) acts.push(set("m/" + g.key, g.prices[g.sel]));
        acts.push(set("d/" + g.key, g.descs[g.sel]));
      }
    });
    return acts;
  }
  function descRefs(cg) {
    const gs = MENU[cg].groups.slice().sort(function (a, b) { return (b.first ? 1 : 0) - (a.first ? 1 : 0); });
    const out = [];
    gs.forEach(function (g) {
      if (g.multi) g.labels.forEach(function (_, i) { out.push(X.r("d/" + g.key + "/" + i)); });
      else out.push(X.r("d/" + g.key));
    });
    return out;
  }
  // пересчёт итогов чека
  function recalcCheque() {
    const P = [];
    const Q = [];
    for (let i = 1; i <= NSLOT; i++) {
      P.push(X.r("sl/" + i + "/p"));
      Q.push(X.r("sl/" + i + "/q"));
    }
    return [
      set("ch/S", sumOf(P)),
      set("ch/cnt", sumOf(Q)),
      set("ch/D", div(X.r("ch/S"), 10)),
      set("ch/T", sub(X.r("ch/S"), X.r("ch/D"))),
    ]
      .concat(fmtMoney("ch/sumStr", "ch/S", " "))
      .concat(fmtMoney("ch/discStr", "ch/D", "−"))
      .concat(fmtMoney("ch/totStr", "ch/T", " "))
      .concat([
        set("ch/pay", cc("Оплатить", X.r("ch/totStr"), " BYN")),
        set("ch/payInfo", cc("К оплате:", X.r("ch/totStr"), " BYN")),
        set("ch/cntStr", cc("Позиций в чеке: ", X.r("ch/cnt"))),
        cond([
          [cmp("GREATER_THAN", X.r("ch/cnt"), 0), [set("ch/has", true), set("ch/empty", false)]],
          [null, [set("ch/has", false), set("ch/empty", true)]],
        ]),
      ]);
  }
  function addToCheque(cg) {
    const blocks = [];
    for (let i = 1; i <= NSLOT; i++) {
      blocks.push([isT("sl/" + i + "/occ", false), [
        set("sl/" + i + "/occ", true),
        set("sl/" + i + "/q", 1),
        set("sl/" + i + "/name", X.r("cur/name")),
        set("sl/" + i + "/desc", cc.apply(null, descRefs(cg))),
        set("sl/" + i + "/p", X.r("cur/kop")),
        set("sl/" + i + "/ps", X.r("cur/priceStr")),
        set("ch/msgOn", false),
      ]]);
    }
    blocks.push([null, [set("ch/msg", "Чек заполнен: максимум " + NSLOT + " позиций"), set("ch/msgOn", true)]]);
    return [cond(blocks)].concat(recalcCheque()).concat(resetMods(cg)).concat(recomputeCur(cg));
  }
  function copySlot(to, from) {
    return [
      set("sl/" + to + "/occ", X.r("sl/" + from + "/occ")),
      set("sl/" + to + "/q", X.r("sl/" + from + "/q")),
      set("sl/" + to + "/p", X.r("sl/" + from + "/p")),
      set("sl/" + to + "/name", X.r("sl/" + from + "/name")),
      set("sl/" + to + "/desc", X.r("sl/" + from + "/desc")),
      set("sl/" + to + "/ps", X.r("sl/" + from + "/ps")),
    ];
  }
  function clearSlot(i) {
    return [
      set("sl/" + i + "/occ", false),
      set("sl/" + i + "/q", 0),
      set("sl/" + i + "/p", 0),
      set("sl/" + i + "/name", " "),
      set("sl/" + i + "/desc", " "),
      set("sl/" + i + "/ps", " "),
    ];
  }
  function removeSlot(i) {
    let acts = [];
    for (let j = i; j < NSLOT; j++) acts = acts.concat(copySlot(j, j + 1));
    acts = acts.concat(clearSlot(NSLOT));
    acts.push(set("ch/msgOn", false));
    return acts.concat(recalcCheque());
  }
  function clearCheque() {
    let acts = [];
    for (let i = 1; i <= NSLOT; i++) acts = acts.concat(clearSlot(i));
    acts.push(set("ch/msgOn", false));
    return acts.concat(recalcCheque());
  }

  // =====================================================
  // Верхняя панель (вкладки кликабельны)
  // =====================================================
  function header(f, active) {
    rect(f, 0, 0, 1280, 64, "#4E342E");
    text(f, 24, 18, "CoffeeFlow", 22, "Bold", "#FFFFFF");
    const items = ["Заказ", "Склад", "Персонал", "Клиенты"];
    const dest = ["orderCoffee", "stock", "sched", "clients"];
    items.forEach(function (n, i) {
      const tab = box(f, 240 + i * 130, 12, 116, 40, "Nav / " + n);
      if (i === active) rect(tab, 0, 0, 116, 40, "#6D4C41", { radius: 20 });
      centered(tab, 116, 40, n, 15, i === active ? "Bold" : "Medium", "#FFFFFF");
      if (i !== active) on(tab, function () { return [A.go(S[dest[i]])]; });
    });
    const u = text(f, 880, 0, "Анна К. · смена 07:00–15:00", 14, "Medium", "#FFFFFF", { w: 376, align: "RIGHT" });
    u.y = 32 - u.height / 2;
  }

  // =====================================================
  // Экран «Заказ» (3 фрейма: Кофе / Чай / Десерты)
  // =====================================================
  function chipGroup(f, g, cg) {
    text(f, 924, g.y, g.title, 13, "Bold", "#757575");
    g.labels.forEach(function (label, i) {
      const k = "chip/" + g.key + "/" + i;
      const w = 104;
      const chip = box(f, 924 + i * 114, g.y + 28, w, g.h, "Chip / " + label.replace(/\n/g, " "));
      rect(chip, 0, 0, w, g.h, "#EFEBE9", { radius: 10 });
      centered(chip, w, g.h, label, 12, "Medium", "#4E342E");
      const sel = box(chip, 0, 0, w, g.h, "Chip selected");
      rect(sel, 0, 0, w, g.h, "#4E342E", { radius: 10 });
      centered(sel, w, g.h, label, 12, "Medium", "#FFFFFF");
      bindVisible(sel, k);
      if (g.multi) {
        // переключатель: клик по серому — включить, по тёмному — выключить
        on(chip, function () {
          return [set(k, true), set("m/" + g.key + "/" + i, g.prices[i]), set("d/" + g.key + "/" + i, g.descs[i])]
            .concat(recomputeCur(cg));
        });
        on(sel, function () {
          return [set(k, false), set("m/" + g.key + "/" + i, 0), set("d/" + g.key + "/" + i, "")]
            .concat(recomputeCur(cg));
        });
      } else {
        // радио: выбрать этот, снять остальные
        on(chip, function () {
          let acts = g.labels.map(function (_, j) { return set("chip/" + g.key + "/" + j, j === i); });
          if (V["m/" + g.key]) acts.push(set("m/" + g.key, g.prices[i]));
          acts.push(set("d/" + g.key, g.descs[i]));
          return acts.concat(recomputeCur(cg));
        });
      }
    });
  }

  function buildOrder(cg, idx) {
    const m = MENU[cg];
    const f = makeFrame(m.frame, idx);
    S[m.key] = f;
    header(f, 0);

    // Строка гостя
    rect(f, 0, 64, 1280, 48, "#FFF8E1");
    const gl = text(f, 24, 80, INIT["order/guestLine"], 14, "Medium", "#5D4037");
    bindText(gl, "order/guestLine");
    const sw = button(f, 1096, 72, 160, 32, "Сменить гостя", "#FFFFFF", "#4E342E", 13, { stroke: "#BCAAA4" });
    on(sw.f, function () { return [A.open(S.ovGuest)]; });

    // Левая панель — чек
    rect(f, 0, 112, 340, 688, "#FFFFFF");
    rect(f, 340, 112, 1, 688, "#E0D6CF");
    const ttl = text(f, 24, 128, INIT["ch/title"], 18, "Bold", null, { w: 200 });
    bindText(ttl, "ch/title");
    const clr = box(f, 236, 128, 80, 28, "Action / Очистить");
    text(clr, 0, 4, "Очистить", 13, "Medium", "#C62828", { w: 80, align: "RIGHT" });
    on(clr, function () { return clearCheque(); });

    const msg = text(f, 24, 154, INIT["ch/msg"], 12, "Medium", "#C62828", { w: 292 });
    bindText(msg, "ch/msg");
    bindVisible(msg, "ch/msgOn");

    const hint = text(f, 24, 182, "Чек пуст. Выберите позицию справа и нажмите «Добавить в чек».", 13, "Regular", "#9E9E9E", { w: 292 });
    bindVisible(hint, "ch/empty");

    // Позиции чека: авто-лэйаут, пустые слоты схлопываются
    const lst = stack(f, 0, 176, 340, 2, "Cheque / позиции");
    for (let i = 1; i <= NSLOT; i++) {
      const sl = figma.createFrame();
      sl.name = "Cheque / позиция " + i;
      sl.resize(340, 54);
      sl.fills = [];
      sl.clipsContent = false;
      lst.appendChild(sl);
      const nm = text(sl, 24, 2, INIT["sl/" + i + "/name"], 15, "Bold", null, { w: 190 });
      bindText(nm, "sl/" + i + "/name");
      const pr = text(sl, 214, 2, INIT["sl/" + i + "/ps"], 15, "Bold", "#212121", { w: 70, align: "RIGHT" });
      bindText(pr, "sl/" + i + "/ps");
      const ds = text(sl, 24, 22, INIT["sl/" + i + "/desc"], 11, "Regular", "#757575", { w: 270, h: 28 });
      bindText(ds, "sl/" + i + "/desc");
      const rm = box(sl, 296, 0, 28, 28, "Action / удалить позицию " + i);
      centered(rm, 28, 28, "×", 20, "Bold", "#C62828");
      on(rm, function () { return removeSlot(i); });
      bindVisible(sl, "sl/" + i + "/occ");
    }

    // Итоги
    const t = box(f, 0, 540, 340, 248, "Totals");
    rect(t, 24, 0, 292, 1, "#E0D6CF");
    const rows = [["Сумма", "ch/sumStr"], ["Скидка 10 %", "ch/discStr"]];
    rows.forEach(function (r, i) {
      text(t, 24, 16 + i * 28, r[0], 14, "Regular", "#616161");
      const v = text(t, 196, 16 + i * 28, INIT[r[1]], 14, "Medium", "#212121", { w: 120, align: "RIGHT" });
      bindText(v, r[1]);
    });
    text(t, 24, 72, "Бонусы", 14, "Regular", "#616161");
    text(t, 216, 72, "0,00", 14, "Medium", "#212121", { w: 100, align: "RIGHT" });
    text(t, 24, 116, "Итого", 16, "Bold");
    const tot = text(t, 120, 104, INIT["ch/totStr"], 30, "Bold", "#2E7D32", { w: 196, align: "RIGHT" });
    bindText(tot, "ch/totStr");
    const pay = button(t, 24, 172, 292, 64, INIT["ch/pay"], "#2E7D32", "#FFFFFF", 18, { radius: 12 });
    bindText(pay.t, "ch/pay");
    on(pay.f, function () {
      return [cond([
        [cmp("GREATER_THAN", X.r("ch/cnt"), 0), [A.open(S.ovPay)]],
        [null, [set("ch/msg", "Добавьте хотя бы одну позицию"), set("ch/msgOn", true)]],
      ])];
    });

    // Категории
    CATS.forEach(function (c, i) {
      const tb = box(f, 364 + i * 124, 128, 112, 40, "Tab / " + MENU[c].label);
      rect(tb, 0, 0, 112, 40, MENU[c].color, { radius: 20, stroke: c === cg ? "#3E2723" : undefined, sw: 3 });
      centered(tb, 112, 40, MENU[c].label, 14, "Bold", "#FFFFFF");
      if (c !== cg) {
        on(tb, function () {
          return [A.go(S[MENU[c].key])]
            .concat(selectTile(c, 0)).concat(resetMods(c)).concat(recomputeCur(c))
            .concat([set("ch/msgOn", false)]);
        });
      }
    });

    // Сетка напитков
    m.items.forEach(function (it, i) {
      const name = it[0];
      const price = it[1];
      const x = 364 + (i % 3) * 180;
      const y = 192 + Math.floor(i / 3) * 108;
      const tile = box(f, x, y, 168, 96, "Tile / " + name);
      rect(tile, 0, 0, 168, 96, m.color, { radius: 12 });
      text(tile, 12, 14, name, 15, "Bold", "#FFFFFF", { w: 144 });
      text(tile, 12, 64, fmtC(price) + " BYN", 14, "Medium", "#FFFFFF");
      if (name === "Раф") {
        rect(tile, 12, 40, 112, 20, "#F9A825", { radius: 10 });
        const w = text(tile, 12, 40, "Мало молока", 11, "Bold", "#3E2723", { w: 112, align: "CENTER" });
        w.y = 50 - w.height / 2;
      }
      const hl = rect(tile, 0, 0, 168, 96, null, { radius: 12, stroke: "#FFB300", sw: 4 });
      hl.name = "Selected";
      bindVisible(hl, "tile/" + name);
      on(tile, function () { return selectTile(cg, i).concat(recomputeCur(cg)); });
    });

    // Правая панель — модификаторы
    rect(f, 900, 112, 380, 688, "#FFFFFF");
    rect(f, 900, 112, 1, 688, "#E0D6CF");
    const pt = text(f, 924, 128, INIT["order/panelTitle"], 18, "Bold", null, { w: 340 });
    bindText(pt, "order/panelTitle");
    m.groups.forEach(function (g) { chipGroup(f, g, cg); });
    const cl = text(f, 924, 678, INIT["cur/label"], 14, "Bold", "#2E7D32", { w: 332 });
    bindText(cl, "cur/label");
    const add2 = button(f, 924, 712, 332, 64, "Добавить в чек", "#4E342E", "#FFFFFF", 16, { radius: 12 });
    on(add2.f, function () { return addToCheque(cg); });
  }
  buildOrder("coffee", 0);
  buildOrder("tea", 1);
  buildOrder("dessert", 2);

  // =====================================================
  // Логика склада
  // =====================================================
  function stockRecalc() {
    let acts = [];
    STK.forEach(function (it, i) {
      acts.push(cond([
        [cmp("LESS_THAN", X.r("st/rem/" + i), it.rop), [
          set("st/alert/" + i, true), set("st/ok/" + i, false), set("st/flag/" + i, 1),
        ]],
        [null, [set("st/alert/" + i, false), set("st/ok/" + i, true), set("st/flag/" + i, 0)]],
      ]));
      acts.push(set("st/remStr/" + i, cc(" ", X.r("st/rem/" + i))));
    });
    acts.push(set("st/cnt", sumOf(STK.map(function (_, i) { return X.r("st/flag/" + i); }))));
    acts.push(set("st/cntStr", cc("Ниже точки перезаказа: ", X.r("st/cnt"))));
    acts.push(cond([
      [cmp("GREATER_THAN", X.r("st/cnt"), 0), [set("st/pillRed", true), set("st/pillGreen", false)]],
      [null, [set("st/pillRed", false), set("st/pillGreen", true)]],
    ]));
    return acts;
  }
  function reqRowRefresh(i) {
    return [
      set("st/reqStr/" + i, cc(" ", X.r("st/req/" + i))),
      cond([
        [cmp("GREATER_THAN", X.r("st/req/" + i), 0), [set("st/pos/" + i, 1)]],
        [null, [set("st/pos/" + i, 0)]],
      ]),
    ];
  }
  function reqCountRefresh() {
    return [
      set("st/rcnt", sumOf(STK.map(function (_, i) { return X.r("st/pos/" + i); }))),
      set("st/rcntStr", cc("Позиций в заявке: ", X.r("st/rcnt"))),
    ];
  }
  function reqClearAll() {
    let acts = [];
    STK.forEach(function (_, i) { acts.push(set("st/req/" + i, 0)); acts = acts.concat(reqRowRefresh(i)); });
    return acts.concat(reqCountRefresh()).concat([set("st/reqMsgOn", false)]);
  }
  function reqFillRecommended() {
    let acts = [];
    STK.forEach(function (it, i) {
      acts.push(cond([
        [isT("st/alert/" + i), [set("st/req/" + i, it.rec)]],
        [null, [set("st/req/" + i, 0)]],
      ]));
      acts = acts.concat(reqRowRefresh(i));
    });
    return acts.concat(reqCountRefresh()).concat([set("st/reqMsgOn", false)]);
  }
  function reqSend() {
    let acts = [];
    STK.forEach(function (_, i) {
      acts.push(set("st/pend/" + i, add(X.r("st/pend/" + i), X.r("st/req/" + i))));
      acts.push(set("st/req/" + i, 0));
      acts.push(set("st/reqStr/" + i, jn(0)));
      acts.push(set("st/pos/" + i, 0));
    });
    acts.push(set("st/pendList", ""));
    STK.forEach(function (it, i) {
      acts.push(cond([[cmp("GREATER_THAN", X.r("st/pend/" + i), 0), [
        set("st/pendList", cc(X.r("st/pendList"), "• " + it.n + " — ", X.r("st/pend/" + i), " " + it.unit + "\n")),
      ]]]));
    });
    acts = acts.concat([
      set("st/hasOrder", true),
      set("st/msg", cc("Заявка № ", X.r("st/reqNo"), " отправлена поставщику")),
      set("st/banner", true),
      set("st/reqNo", add(X.r("st/reqNo"), 1)),
      set("st/reqHead", cc("Заявка № ", X.r("st/reqNo"), " · черновик")),
      set("st/rcnt", 0),
      set("st/rcntStr", "Позиций в заявке: 0"),
      set("st/reqMsgOn", false),
      A.go(S.stock),
    ]);
    return [cond([
      [cmp("GREATER_THAN", X.r("st/rcnt"), 0), acts],
      [null, [set("st/reqMsg", "Добавьте в заявку хотя бы одну позицию"), set("st/reqMsgOn", true)]],
    ])];
  }
  function receiveDelivery() {
    let acts = [];
    STK.forEach(function (_, i) {
      acts.push(set("st/rem/" + i, add(X.r("st/rem/" + i), X.r("st/pend/" + i))));
      acts.push(set("st/pend/" + i, 0));
    });
    acts = acts.concat(stockRecalc());
    acts = acts.concat([
      set("st/pendList", NO_ORDER),
      set("st/hasOrder", false),
      set("st/msg", "Поставка принята, остатки обновлены"),
      set("st/banner", true),
      A.close(),
    ]);
    return [cond([
      [isT("st/hasOrder"), acts],
      [null, [set("st/msg", "Нет отправленных заявок для приёмки"), set("st/banner", true), A.close()]],
    ])];
  }

  // =====================================================
  // Экран «Остатки и заявки»
  // =====================================================
  const f2 = makeFrame("Склад — Остатки и заявки", 3);
  S.stock = f2;
  header(f2, 1);
  text(f2, 24, 84, "Остатки и заявки", 24, "Bold");

  const pillRed = box(f2, 24, 130, 280, 40, "Warning / ниже точки перезаказа");
  rect(pillRed, 0, 0, 280, 40, "#FDECEA", { radius: 20, stroke: "#E57373" });
  const pr1 = centered(pillRed, 280, 40, INIT["st/cntStr"], 14, "Bold", "#C62828");
  bindText(pr1, "st/cntStr");
  bindVisible(pillRed, "st/pillRed");
  const pillGreen = box(f2, 24, 130, 280, 40, "Warning / всё в норме");
  rect(pillGreen, 0, 0, 280, 40, "#E8F5E9", { radius: 20, stroke: "#81C784" });
  centered(pillGreen, 280, 40, "Ниже точки перезаказа: 0", 14, "Bold", "#2E7D32");
  bindVisible(pillGreen, "st/pillGreen");

  const bn = box(f2, 330, 130, 660, 40, "Banner");
  rect(bn, 0, 0, 660, 40, "#E8F5E9", { radius: 20, stroke: "#81C784" });
  const bt = text(bn, 0, 0, INIT["st/msg"], 14, "Bold", "#2E7D32", { w: 660, align: "CENTER" });
  bt.y = (40 - bt.height) / 2;
  bindText(bt, "st/msg");
  bindVisible(bn, "st/banner");

  const reqBtn = button(f2, 1020, 124, 236, 52, "Составить заявку", "#2E7D32", "#FFFFFF", 16, { radius: 12 });
  on(reqBtn.f, function () { return [set("st/reqMsgOn", false), set("st/banner", false), A.go(S.req)]; });

  rect(f2, 24, 196, 1232, 44, "#EFEBE9", { radius: 8 });
  const cols2 = [
    ["Ингредиент", 40, 300, "LEFT"],
    ["Остаток", 360, 120, "RIGHT"],
    ["Минимум", 500, 120, "RIGHT"],
    ["Точка перезаказа", 640, 180, "RIGHT"],
    ["Рекомендуется заказать", 850, 230, "RIGHT"],
    ["Ед.", 1110, 120, "LEFT"],
  ];
  cols2.forEach(function (c) { cell(f2, c[1], 196, 44, c[2], c[0], 13, "Bold", "#4E342E", c[3]); });
  STK.forEach(function (it, i) {
    const y = 244 + i * 56;
    rect(f2, 24, y, 1232, 52, "#FFFFFF", { radius: 8 });
    const red = rect(f2, 24, y, 1232, 52, "#FDECEA", { radius: 8 });
    red.name = "Row alert";
    bindVisible(red, "st/alert/" + i);
    cell(f2, 40, y, 52, 300, it.n, 15, "Medium");
    const r1 = cell(f2, 360, y, 52, 120, INIT["st/remStr/" + i], 15, "Bold", "#C62828", "RIGHT");
    bindText(r1, "st/remStr/" + i);
    bindVisible(r1, "st/alert/" + i);
    const r2 = cell(f2, 360, y, 52, 120, INIT["st/remStr/" + i], 15, "Medium", "#212121", "RIGHT");
    bindText(r2, "st/remStr/" + i);
    bindVisible(r2, "st/ok/" + i);
    cell(f2, 500, y, 52, 120, String(it.min), 15, "Regular", "#616161", "RIGHT");
    cell(f2, 640, y, 52, 180, String(it.rop), 15, "Regular", "#616161", "RIGHT");
    const g1 = cell(f2, 850, y, 52, 230, String(it.rec), 15, "Bold", "#2E7D32", "RIGHT");
    bindVisible(g1, "st/alert/" + i);
    const g2 = cell(f2, 850, y, 52, 230, "0", 15, "Bold", "#9E9E9E", "RIGHT");
    bindVisible(g2, "st/ok/" + i);
    cell(f2, 1110, y, 52, 120, it.unit, 14, "Regular", "#616161");
  });
  text(f2, 24, 646,
    "Рекомендуемый объём: Q = d·(L + T) + SS − Q_тек, округлено до кратности упаковки поставщика.",
    12, "Regular", "#757575");
  const recvBtn = button(f2, 24, 696, 220, 52, "Принять поставку", "#FFFFFF", "#4E342E", 15, { stroke: "#BCAAA4", radius: 12 });
  const invBtn = button(f2, 260, 696, 220, 52, "Инвентаризация", "#FFFFFF", "#4E342E", 15, { stroke: "#BCAAA4", radius: 12 });
  on(recvBtn.f, function () { return [A.open(S.ovRecv)]; });
  on(invBtn.f, function () { return [A.open(S.ovInv)]; });

  // =====================================================
  // Экран «Составление заявки» (новый)
  // =====================================================
  const f5 = makeFrame("Склад — Составление заявки", 4);
  S.req = f5;
  header(f5, 1);
  text(f5, 24, 84, "Составление заявки", 24, "Bold");
  const rh = text(f5, 300, 92, INIT["st/reqHead"], 16, "Medium", "#757575", { w: 400 });
  bindText(rh, "st/reqHead");
  text(f5, 24, 122, "Задайте количество по каждой позиции кнопками «−» и «+». Шаг соответствует упаковке поставщика.",
    13, "Regular", "#757575");

  rect(f5, 24, 150, 1232, 36, "#EFEBE9", { radius: 8 });
  const cols5 = [
    ["Ингредиент", 40, 250, "LEFT"],
    ["Остаток", 300, 100, "RIGHT"],
    ["Рекомендуется", 420, 120, "RIGHT"],
    ["Упаковка", 560, 110, "RIGHT"],
    ["Количество в заявке", 720, 216, "CENTER"],
    ["Ед.", 960, 80, "LEFT"],
  ];
  cols5.forEach(function (c) { cell(f5, c[1], 150, 36, c[2], c[0], 13, "Bold", "#4E342E", c[3]); });
  STK.forEach(function (it, i) {
    const y = 192 + i * 52;
    rect(f5, 24, y, 1232, 48, "#FFFFFF", { radius: 8 });
    cell(f5, 40, y, 48, 250, it.n, 15, "Medium");
    const r5 = cell(f5, 300, y, 48, 100, INIT["st/remStr/" + i], 15, "Regular", "#616161", "RIGHT");
    bindText(r5, "st/remStr/" + i);
    const g1 = cell(f5, 420, y, 48, 120, String(it.rec), 15, "Bold", "#2E7D32", "RIGHT");
    bindVisible(g1, "st/alert/" + i);
    const g2 = cell(f5, 420, y, 48, 120, "0", 15, "Bold", "#9E9E9E", "RIGHT");
    bindVisible(g2, "st/ok/" + i);
    cell(f5, 560, y, 48, 110, String(it.step), 14, "Regular", "#616161", "RIGHT");
    const minus = box(f5, 720, y + 6, 44, 36, "Stepper / − " + it.n);
    rect(minus, 0, 0, 44, 36, "#EFEBE9", { radius: 10 });
    centered(minus, 44, 36, "−", 20, "Bold", "#4E342E");
    const qty = cell(f5, 768, y, 48, 120, INIT["st/reqStr/" + i], 17, "Bold", "#212121", "CENTER");
    bindText(qty, "st/reqStr/" + i);
    const plus = box(f5, 892, y + 6, 44, 36, "Stepper / + " + it.n);
    rect(plus, 0, 0, 44, 36, "#4E342E", { radius: 10 });
    centered(plus, 44, 36, "+", 20, "Bold", "#FFFFFF");
    cell(f5, 960, y, 48, 80, it.unit, 14, "Regular", "#616161");
    on(minus, function () {
      return [cond([[cmp("GREATER_THAN_OR_EQUAL", X.r("st/req/" + i), it.step),
        [set("st/req/" + i, sub(X.r("st/req/" + i), it.step))]]])]
        .concat(reqRowRefresh(i)).concat(reqCountRefresh()).concat([set("st/reqMsgOn", false)]);
    });
    on(plus, function () {
      return [cond([[cmp("LESS_THAN", X.r("st/req/" + i), 999),
        [set("st/req/" + i, add(X.r("st/req/" + i), it.step))]]])]
        .concat(reqRowRefresh(i)).concat(reqCountRefresh()).concat([set("st/reqMsgOn", false)]);
    });
  });
  const rc = text(f5, 24, 572, INIT["st/rcntStr"], 15, "Bold", "#4E342E", { w: 400 });
  bindText(rc, "st/rcntStr");
  const rmsg = text(f5, 24, 602, INIT["st/reqMsg"], 13, "Medium", "#C62828", { w: 600 });
  bindText(rmsg, "st/reqMsg");
  bindVisible(rmsg, "st/reqMsgOn");

  const fillBtn = button(f5, 24, 680, 280, 52, "Заполнить рекомендуемым", "#FFFFFF", "#4E342E", 15, { stroke: "#BCAAA4", radius: 12 });
  const clrBtn = button(f5, 320, 680, 160, 52, "Очистить", "#FFFFFF", "#C62828", 15, { stroke: "#BCAAA4", radius: 12 });
  const backBtn = button(f5, 820, 680, 180, 52, "К остаткам", "#FFFFFF", "#4E342E", 15, { stroke: "#BCAAA4", radius: 12 });
  const sendBtn = button(f5, 1020, 680, 236, 52, "Отправить заявку", "#2E7D32", "#FFFFFF", 16, { radius: 12 });
  on(fillBtn.f, function () { return reqFillRecommended(); });
  on(clrBtn.f, function () { return reqClearAll(); });
  on(backBtn.f, function () { return [A.go(S.stock)]; });
  on(sendBtn.f, function () { return reqSend(); });

  // =====================================================
  // Экран «График и показатели»
  // =====================================================
  const f3 = makeFrame("Персонал — График и показатели", 5);
  S.sched = f3;
  header(f3, 2);
  text(f3, 24, 84, "График и показатели", 24, "Bold");

  // баннер результата
  const sb = box(f3, 320, 82, 360, 36, "Banner");
  rect(sb, 0, 0, 360, 36, "#E8F5E9", { radius: 18, stroke: "#81C784" });
  const sbt = text(sb, 0, 0, INIT["sched/msg"], 13, "Bold", "#2E7D32", { w: 360, align: "CENTER" });
  sbt.y = (36 - sbt.height) / 2;
  bindText(sbt, "sched/msg");
  bindVisible(sb, "sched/banner");

  // выбор недели: ‹ [Неделя …] ›  и «Сегодня»
  const todayBtn = button(f3, 700, 82, 100, 36, "Сегодня", "#FFFFFF", "#4E342E", 13, { stroke: "#BCAAA4", radius: 18 });
  const prevBtn = button(f3, 984, 82, 36, 36, "‹", "#FFFFFF", "#4E342E", 18, { stroke: "#BCAAA4", radius: 18 });
  rect(f3, 1026, 82, 196, 36, "#FFFFFF", { radius: 18, stroke: "#BCAAA4" });
  const wk = text(f3, 1026, 82, INIT["sched/weekLabel"], 13, "Medium", "#4E342E", { w: 196, align: "CENTER" });
  wk.y = 100 - wk.height / 2;
  bindText(wk, "sched/weekLabel");
  const nextBtn = button(f3, 1228, 82, 28, 36, "›", "#FFFFFF", "#4E342E", 18, { stroke: "#BCAAA4", radius: 18 });

  function weekSwitch(w) {
    const acts = [];
    for (let k = 0; k < 4; k++) acts.push(set("sched/w" + k, k === w));
    acts.push(set("sched/weekLabel", "Неделя " + WEEKS[w]));
    return acts;
  }
  on(nextBtn.f, function () {
    return [cond([0, 1, 2].map(function (k) { return [isT("sched/w" + k), weekSwitch(k + 1)]; }))];
  });
  on(prevBtn.f, function () {
    return [cond([3, 2, 1].map(function (k) { return [isT("sched/w" + k), weekSwitch(k - 1)]; }))];
  });
  on(todayBtn.f, function () { return weekSwitch(1); });

  // четыре сетки (по одной на неделю), показывается одна
  const OY = 130;
  for (let w = 0; w < 4; w++) {
    const g = box(f3, 0, OY, 1280, 296, "Grid / неделя " + (w + 1) + " (" + WEEKS[w] + ")");
    rect(g, 24, 140 - OY, 1232, 36, "#EFEBE9", { radius: 8 });
    cell(g, 40, 140 - OY, 36, 180, "Сотрудник", 13, "Bold", "#4E342E");
    for (let d = 0; d < 7; d++) {
      cell(g, 232 + d * 144, 140 - OY, 36, 144, dayLabel(w, d), 13, "Bold", "#4E342E", "CENTER");
    }
    if (w === 1) rect(g, 232 + 144, 176 - OY, 144, 220, "#FFF8E1"); // сегодня (вт 17.11)
    BASE.forEach(function (st, s) {
      const y = 176 + s * 44 - OY;
      cell(g, 40, y, 44, 180, st[0], 14, "Medium");
      for (let d = 0; d < 7; d++) {
        const blk = box(g, 232 + d * 144 + 6, y + 6, 132, 32, "Shift / " + st[0] + " / " + dayLabel(w, d));
        const bg = rect(blk, 0, 0, 132, 32, SCHED[w][s][d].color, { radius: 8 });
        bindFill(bg, ck(w, s, d, "c"));
        const tx = centered(blk, 132, 32, INIT[ck(w, s, d, "t")], 12, "Medium", "#37474F");
        bindText(tx, ck(w, s, d, "t"));
        const idx = w * 35 + s * 7 + d;
        on(blk, function () {
          return [
            set("edit/idx", idx),
            set("edit/who", st[0]),
            set("edit/when", dayLabel(w, d) + " · неделя " + WEEKS[w]),
            set("edit/a", X.r(ck(w, s, d, "a"))),
            set("edit/b", X.r(ck(w, s, d, "b"))),
            set("edit/label", X.r(ck(w, s, d, "t"))),
            set("edit/color", X.r(ck(w, s, d, "c"))),
            cond([
              [cmp("GREATER_THAN", X.r(ck(w, s, d, "a")), 0), [set("edit/on", true)]],
              [null, [set("edit/on", false)]],
            ]),
            A.open(S.ovShift),
          ];
        });
      }
    });
    bindVisible(g, "sched/w" + w);
  }

  // легенда
  [["Утро 07–15", "M"], ["День 11–19", "D"], ["Вечер 15–22", "E"], ["Выходной", "O"]].forEach(function (l, i) {
    rect(f3, 40 + i * 170, 410, 16, 16, COL[l[1]], { radius: 4 });
    text(f3, 62 + i * 170, 410, l[0], 12, "Regular", "#616161");
  });
  text(f3, 24 + 600, 410, "Нажмите на смену, чтобы изменить её", 12, "Regular", "#9E9E9E");

  text(f3, 24, 448, "Показатели сотрудников за неделю", 18, "Bold");
  rect(f3, 24, 484, 1232, 36, "#EFEBE9", { radius: 8 });
  const cols3 = [
    ["Сотрудник", 40, 220, "LEFT"],
    ["Средний чек, BYN", 270, 150, "RIGHT"],
    ["Заказов в час", 440, 130, "RIGHT"],
    ["Доля допродаж", 590, 140, "RIGHT"],
    ["Отмены и возвраты", 750, 160, "RIGHT"],
    ["K", 930, 80, "CENTER"],
    ["Премия", 1030, 210, "LEFT"],
  ];
  cols3.forEach(function (c) { cell(f3, c[1], 484, 36, c[2], c[0], 13, "Bold", "#4E342E", c[3]); });
  const kpi = [
    ["Анна К.", "11,44", "24", "33 %", "2,0 %", "1,01", true, "Φ · 1,01 — план выполнен"],
    ["Михаил Ч.", "10,20", "22", "25 %", "3,1 %", "0,87", false, "Φ · 0,87 — ниже плана"],
    ["Елена Д.", "12,10", "26", "36 %", "1,8 %", "1,12", true, "Φ · 1,12 — план выполнен"],
  ];
  kpi.forEach(function (k, i) {
    const y = 524 + i * 48;
    rect(f3, 24, y, 1232, 44, "#FFFFFF", { radius: 8 });
    cell(f3, 40, y, 44, 220, k[0], 14, "Medium");
    cell(f3, 270, y, 44, 150, k[1], 14, "Regular", "#212121", "RIGHT");
    cell(f3, 440, y, 44, 130, k[2], 14, "Regular", "#212121", "RIGHT");
    cell(f3, 590, y, 44, 140, k[3], 14, "Regular", "#212121", "RIGHT");
    cell(f3, 750, y, 44, 160, k[4], 14, "Regular", "#212121", "RIGHT");
    rect(f3, 940, y + 8, 60, 28, k[6] ? "#C8E6C9" : "#FFE0B2", { radius: 14 });
    cell(f3, 940, y + 8, 28, 60, k[5], 13, "Bold", k[6] ? "#2E7D32" : "#E65100", "CENTER");
    cell(f3, 1030, y, 44, 210, k[7], 13, "Regular", "#616161");
  });

  // =====================================================
  // Экран «Карточка клиента»
  // =====================================================
  const f4 = makeFrame("Клиенты — Карточка клиента", 6);
  S.clients = f4;
  header(f4, 3);

  rect(f4, 24, 88, 420, 688, "#FFFFFF", { radius: 16 });
  circle(f4, 48, 112, 72, "#8D6E63");
  const ini = text(f4, 48, 112, "АП", 24, "Bold", "#FFFFFF", { w: 72, align: "CENTER" });
  ini.y = 148 - ini.height / 2;
  const cn = text(f4, 140, 118, INIT["client/name"], 20, "Bold", null, { w: 290 });
  bindText(cn, "client/name");
  text(f4, 140, 148, "+375 29 123-45-67", 14, "Regular", "#616161");
  rect(f4, 140, 174, 120, 26, "#ECEFF1", { radius: 13, stroke: "#90A4AE" });
  const lv = text(f4, 140, 174, "Серебряный", 12, "Bold", "#455A64", { w: 120, align: "CENTER" });
  lv.y = 187 - lv.height / 2;

  text(f4, 48, 236, "БОНУСНЫЙ БАЛАНС", 12, "Bold", "#757575");
  const bb = text(f4, 48, 256, INIT["client/bonus"], 36, "Bold", "#2E7D32", { w: 372 });
  bindText(bb, "client/bonus");
  text(f4, 48, 304, "Бонусы действуют до 31.01.2027", 12, "Regular", "#757575");

  text(f4, 48, 352, "ШТАМПЫ — «ШЕСТОЙ НАПИТОК В ПОДАРОК»", 12, "Bold", "#757575");
  for (let i = 0; i < 6; i++) {
    circle(f4, 48 + i * 56, 380, 44, i < 4 ? "#8D6E63" : "#FFFFFF", { stroke: "#8D6E63", sw: 2 });
    const n = text(f4, 48 + i * 56, 380, String(i + 1), 16, "Bold", i < 4 ? "#FFFFFF" : "#8D6E63", { w: 44, align: "CENTER" });
    n.y = 402 - n.height / 2;
  }
  text(f4, 48, 436, "До подарка осталось 2 напитка", 13, "Medium", "#4E342E");

  text(f4, 48, 488, "УРОВЕНЬ", 12, "Bold", "#757575");
  text(f4, 48, 508, "Серебряный → Золотой", 15, "Bold");
  rect(f4, 48, 540, 372, 12, "#ECEFF1", { radius: 6 });
  rect(f4, 48, 540, 279, 12, "#FFB300", { radius: 6 });
  text(f4, 48, 560, "187,50 из 250,00 BYN за 90 дней. До золотого осталось 62,50 BYN", 12, "Regular", "#616161", { w: 372 });
  text(f4, 48, 614, "Ставка начисления: 5 %", 13, "Medium", "#4E342E");
  text(f4, 48, 640, "Согласие на обработку данных: 03.09.2026", 12, "Regular", "#757575");

  rect(f4, 468, 88, 788, 688, "#FFFFFF", { radius: 16 });
  text(f4, 492, 108, "Последние покупки", 20, "Bold");

  const cb = box(f4, 900, 104, 332, 36, "Banner");
  rect(cb, 0, 0, 332, 36, "#E8F5E9", { radius: 18, stroke: "#81C784" });
  const cbt = text(cb, 0, 0, INIT["client/msg"], 13, "Bold", "#2E7D32", { w: 332, align: "CENTER" });
  cbt.y = (36 - cbt.height) / 2;
  bindText(cbt, "client/msg");
  bindVisible(cb, "client/banner");

  rect(f4, 492, 152, 740, 40, "#EFEBE9", { radius: 8 });
  const cols4 = [
    ["Дата", 508, 140, "LEFT"],
    ["Чек", 660, 100, "LEFT"],
    ["Сумма, BYN", 780, 140, "RIGHT"],
    ["Скидка, BYN", 940, 120, "RIGHT"],
    ["Бонусы", 1080, 130, "RIGHT"],
  ];
  cols4.forEach(function (c) { cell(f4, c[1], 152, 40, c[2], c[0], 13, "Bold", "#4E342E", c[3]); });
  const hist = [
    ["17.11.2026", "№ 127", "7,25", "1,25", "+0,36 / −4,00"],
    ["15.11.2026", "№ 311", "6,50", "0,00", "+0,33"],
    ["12.11.2026", "№ 288", "9,80", "0,00", "+0,49"],
    ["09.11.2026", "№ 145", "13,00", "1,30", "+0,59"],
    ["06.11.2026", "№ 214", "7,00", "0,00", "+0,35"],
    ["03.11.2026", "№ 175", "8,50", "0,00", "+0,43"],
  ];
  hist.forEach(function (h, i) {
    const y = 196 + i * 48;
    rect(f4, 492, y, 740, 44, i % 2 === 0 ? "#FFFFFF" : "#FAF7F4", { radius: 6 });
    cell(f4, 508, y, 44, 140, h[0], 14);
    cell(f4, 660, y, 44, 100, h[1], 14, "Regular", "#616161");
    cell(f4, 780, y, 44, 140, h[2], 14, "Medium", "#212121", "RIGHT");
    cell(f4, 940, y, 44, 120, h[3], 14, "Regular", "#616161", "RIGHT");
    cell(f4, 1080, y, 44, 130, h[4], 13, "Medium", "#2E7D32", "RIGHT");
  });

  const wo = button(f4, 492, 676, 220, 56, "Списать бонусы", "#2E7D32", "#FFFFFF", 15, { radius: 12 });
  const hi = button(f4, 728, 676, 220, 56, "История операций", "#FFFFFF", "#4E342E", 15, { stroke: "#BCAAA4", radius: 12 });
  const ed = button(f4, 964, 676, 220, 56, "Редактировать", "#FFFFFF", "#4E342E", 15, { stroke: "#BCAAA4", radius: 12 });
  on(wo.f, function () { return [A.open(S.ovWriteoff)]; });
  on(hi.f, function () { return [A.open(S.ovHist)]; });
  on(ed.f, function () { return [A.open(S.ovEdit)]; });

  // =====================================================
  // Оверлеи (модальные окна) — лежат рядом под основными экранами
  // =====================================================
  let ovX = 0;
  function overlayFrame(name, w) {
    const f = figma.createFrame();
    f.name = "Overlay — " + name;
    f.resize(w, 200);
    f.x = ovX;
    f.y = 900;
    ovX += w + 80;
    f.fills = solid("#FFFFFF");
    f.cornerRadius = 16;
    f.clipsContent = true;
    figma.currentPage.appendChild(f);
    try {
      f.overlayPositionType = "CENTER";
      f.overlayBackground = { type: "SOLID_COLOR", color: { r: 0, g: 0, b: 0, a: 0.45 } };
      f.overlayBackgroundInteraction = "CLOSE_ON_CLICK_OUTSIDE";
    } catch (e) {
      console.error("overlay props", e);
    }
    return f;
  }
  function modal(name, w, title, lines, buttons) {
    const f = overlayFrame(name, w);
    const pad = 28;
    let y = pad;
    text(f, pad, y, title, 20, "Bold", "#3E2723", { w: w - 2 * pad });
    y += 44;
    lines.forEach(function (l) {
      const o = typeof l === "string" ? { s: l } : l;
      const t = text(f, pad, y, o.bind ? INIT[o.bind] : o.s, o.size || 14, o.style || "Regular", o.color || "#5D4037",
        { w: w - 2 * pad, h: o.fixedH });
      if (o.bind) bindText(t, o.bind);
      y += t.height + 10;
    });
    y += 14;
    if (buttons.length === 2) {
      const bw = (w - 2 * pad - 12) / 2;
      buttons.forEach(function (b, i) {
        const bt2 = button(f, pad + i * (bw + 12), y, bw, 48, b.label, b.primary ? "#2E7D32" : "#FFFFFF",
          b.primary ? "#FFFFFF" : "#4E342E", 15, { radius: 12, stroke: b.primary ? undefined : "#BCAAA4" });
        on(bt2.f, b.actions);
      });
      y += 48;
    } else {
      buttons.forEach(function (b, i) {
        const bt2 = button(f, pad, y, w - 2 * pad, 48, b.label, b.primary ? "#2E7D32" : "#FFFFFF",
          b.primary ? "#FFFFFF" : "#4E342E", 15, { radius: 12, stroke: b.primary ? undefined : "#BCAAA4" });
        on(bt2.f, b.actions);
        y += 48 + (i < buttons.length - 1 ? 12 : 0);
      });
    }
    f.resize(w, y + pad);
    return f;
  }
  function closeOnly() {
    return [A.close()];
  }

  // Заказ: окно оплаты → чек
  S.ovReceipt = null; // создаётся ниже (нужен для SWAP), поэтому кнопку подключаем лениво
  S.ovPay = modal("Оплата", 460, "Оплата чека",
    [
      { bind: "ch/payInfo", size: 26, style: "Bold", color: "#2E7D32" },
      { bind: "ch/cntStr", size: 15 },
      { s: "Скидка 10 % уже учтена в сумме.", size: 13, color: "#757575" },
    ],
    [
      { label: "Отмена", primary: false, actions: closeOnly },
      { label: "Вывести чек", primary: true, actions: function () { return [A.swap(S.ovReceipt)]; } },
    ]);

  // Кассовый чек (авто-лэйаут: пустые строки не занимают места)
  (function buildReceipt() {
    const w = 480;
    const pad = 28;
    const f = overlayFrame("Кассовый чек", w);
    f.layoutMode = "VERTICAL";
    f.primaryAxisSizingMode = "AUTO";
    f.counterAxisSizingMode = "FIXED";
    f.paddingLeft = pad;
    f.paddingRight = pad;
    f.paddingTop = pad;
    f.paddingBottom = pad;
    f.itemSpacing = 0;
    const iw = w - 2 * pad;
    const head = figma.createFrame();
    head.name = "Receipt / шапка";
    head.resize(iw, 118);
    head.fills = [];
    head.clipsContent = false;
    f.appendChild(head);
    text(head, 0, 0, "CoffeeFlow", 22, "Bold", "#3E2723", { w: iw, align: "CENTER" });
    text(head, 0, 30, "Кофейня · ул. Примерная, 1", 12, "Regular", "#757575", { w: iw, align: "CENTER" });
    const rt = text(head, 0, 54, INIT["ch/title"], 16, "Bold", "#212121", { w: iw, align: "CENTER" });
    bindText(rt, "ch/title");
    text(head, 0, 80, "17.11.2026 · кассир Анна К. · оплата картой", 12, "Regular", "#757575", { w: iw, align: "CENTER" });
    rect(head, 0, 108, iw, 1, "#BCAAA4");

    const lines = stack(f, 0, 0, iw, 0, "Receipt / позиции");
    for (let i = 1; i <= NSLOT; i++) {
      const sl = figma.createFrame();
      sl.name = "Receipt / позиция " + i;
      sl.resize(iw, 54);
      sl.fills = [];
      sl.clipsContent = false;
      lines.appendChild(sl);
      const nm = text(sl, 0, 8, INIT["sl/" + i + "/name"], 14, "Medium", "#212121", { w: iw - 90 });
      bindText(nm, "sl/" + i + "/name");
      const pr = text(sl, iw - 90, 8, INIT["sl/" + i + "/ps"], 14, "Bold", "#212121", { w: 90, align: "RIGHT" });
      bindText(pr, "sl/" + i + "/ps");
      const ds = text(sl, 0, 28, INIT["sl/" + i + "/desc"], 11, "Regular", "#757575", { w: iw - 90, h: 24 });
      bindText(ds, "sl/" + i + "/desc");
      bindVisible(sl, "sl/" + i + "/occ");
    }

    const foot = figma.createFrame();
    foot.name = "Receipt / итоги";
    foot.resize(iw, 214);
    foot.fills = [];
    foot.clipsContent = false;
    f.appendChild(foot);
    rect(foot, 0, 4, iw, 1, "#BCAAA4");
    text(foot, 0, 16, "Сумма", 14, "Regular", "#616161");
    const v1 = text(foot, iw - 160, 16, INIT["ch/sumStr"], 14, "Medium", "#212121", { w: 160, align: "RIGHT" });
    bindText(v1, "ch/sumStr");
    text(foot, 0, 40, "Скидка 10 %", 14, "Regular", "#616161");
    const v2 = text(foot, iw - 160, 40, INIT["ch/discStr"], 14, "Medium", "#212121", { w: 160, align: "RIGHT" });
    bindText(v2, "ch/discStr");
    text(foot, 0, 72, "ИТОГО, BYN", 16, "Bold");
    const v3 = text(foot, iw - 220, 64, INIT["ch/totStr"], 28, "Bold", "#2E7D32", { w: 220, align: "RIGHT" });
    bindText(v3, "ch/totStr");
    const bw = (iw - 12) / 2;
    const b1 = button(foot, 0, 140, bw, 52, "Закрыть", "#FFFFFF", "#4E342E", 15, { radius: 12, stroke: "#BCAAA4" });
    const b2 = button(foot, bw + 12, 140, bw, 52, "Новый чек", "#2E7D32", "#FFFFFF", 15, { radius: 12 });
    on(b1.f, closeOnly);
    on(b2.f, function () {
      return clearCheque().concat([
        set("ch/no", add(X.r("ch/no"), 1)),
        set("ch/title", cc("Чек № ", X.r("ch/no"))),
        A.close(),
      ]);
    });
    S.ovReceipt = f;
  })();

  function guestOpt(label, line) {
    return {
      label: label, primary: false,
      actions: function () { return [set("order/guestLine", line), A.close()]; },
    };
  }
  S.ovGuest = modal("Сменить гостя", 520, "Сменить гостя",
    ["Выберите гостя из недавних или продолжите без карты."],
    [
      guestOpt("+375 29 765-43-21 · Золотой · 12,40 BYN",
        "Гость: +375 29 765-43-21   ·   Золотой   ·   Бонусы: 12,40 BYN   ·   Штампы: 1 из 6"),
      guestOpt("+375 33 555-12-34 · Базовый · 0,80 BYN",
        "Гость: +375 33 555-12-34   ·   Базовый   ·   Бонусы: 0,80 BYN   ·   Штампы: 3 из 6"),
      guestOpt("Без карты — продолжить как гость", "Гость без карты лояльности"),
      { label: "Отмена", primary: false, actions: closeOnly },
    ]);

  // Склад
  S.ovRecv = modal("Приёмка поставки", 520, "Принять поставку?",
    [
      "Будут обновлены остатки по отправленной заявке:",
      { bind: "st/pendList", size: 14, color: "#212121", fixedH: 150 },
    ],
    [
      { label: "Отмена", primary: false, actions: closeOnly },
      { label: "Принять", primary: true, actions: receiveDelivery },
    ]);
  S.ovInv = modal("Инвентаризация", 520, "Начать инвентаризацию?",
    ["Все 7 позиций будут отмечены к пересчёту.", "Списания и приёмки на время пересчёта блокируются."],
    [
      { label: "Отмена", primary: false, actions: closeOnly },
      {
        label: "Начать", primary: true,
        actions: function () {
          return [set("st/banner", true), set("st/msg", "Инвентаризация начата: 7 позиций к пересчёту"), A.close()];
        },
      },
    ]);

  // Персонал: редактор смены
  function hourStr(h) {
    return (h < 10 ? "0" : "") + h + ":00";
  }
  function hourLookup(src, dst) {
    const blocks = [];
    for (let h = 6; h <= 24; h++) blocks.push([cmp("EQUALS", X.r(src), h), [set(dst, hourStr(h))]]);
    return [cond(blocks)];
  }
  function editRecalc() {
    return hourLookup("edit/a", "tmp/h1")
      .concat(hourLookup("edit/b", "tmp/h2"))
      .concat([
        set("edit/label", cc(X.r("tmp/h1"), "–", X.r("tmp/h2"))),
        cond([
          [cmp("LESS_THAN", X.r("edit/a"), 10), [set("edit/color", COL.M)]],
          [cmp("LESS_THAN", X.r("edit/a"), 14), [set("edit/color", COL.D)]],
          [null, [set("edit/color", COL.E)]],
        ]),
      ]);
  }
  function stepAct(which, delta) {
    const a = X.r("edit/a");
    const b = X.r("edit/b");
    let guard;
    let acts;
    if (which === "a" && delta > 0) { guard = cmp("LESS_THAN", add(a, 1), b); acts = [set("edit/a", add(a, 1))]; }
    if (which === "a" && delta < 0) { guard = cmp("GREATER_THAN", a, 6); acts = [set("edit/a", sub(a, 1))]; }
    if (which === "b" && delta > 0) { guard = cmp("GREATER_THAN", mul(sub(24, b), b), 0); acts = [set("edit/b", add(b, 1))]; }
    if (which === "b" && delta < 0) { guard = cmp("GREATER_THAN", sub(b, 1), a); acts = [set("edit/b", sub(b, 1))]; }
    return [cond([[guard, acts]])].concat(editRecalc());
  }
  (function buildShiftEditor() {
    const w = 560;
    const pad = 28;
    const iw = w - 2 * pad;
    const f = overlayFrame("Смена сотрудника", w);
    let y = pad;
    text(f, pad, y, "Смена сотрудника", 20, "Bold", "#3E2723", { w: iw });
    y += 40;
    const who = text(f, pad, y, INIT["edit/who"], 18, "Bold", "#212121", { w: iw });
    bindText(who, "edit/who");
    y += 28;
    const wh = text(f, pad, y, INIT["edit/when"], 14, "Regular", "#5D4037", { w: iw });
    bindText(wh, "edit/when");
    y += 34;
    const pv = box(f, pad, y, iw, 52, "Preview");
    const pvr = rect(pv, 0, 0, iw, 52, COL.M, { radius: 12 });
    bindFill(pvr, "edit/color");
    const pvt = centered(pv, iw, 52, INIT["edit/label"], 22, "Bold", "#37474F");
    bindText(pvt, "edit/label");
    y += 52 + 22;
    text(f, pad, y, "БЫСТРЫЙ ВЫБОР СМЕНЫ", 12, "Bold", "#757575");
    y += 24;
    const pw = (iw - 3 * 10) / 4;
    PRESETS.forEach(function (p, i) {
      const b = button(f, pad + i * (pw + 10), y, pw, 56, p.btn, "#EFEBE9", "#4E342E", 13, { radius: 12 });
      on(b.f, function () {
        return [
          set("edit/a", p.a), set("edit/b", p.b), set("edit/label", p.label), set("edit/color", p.color),
          set("edit/on", p.a > 0),
        ];
      });
    });
    y += 56 + 22;
    // подстройка времени (скрыта для выходного)
    const adj = box(f, 0, y, w, 120, "Время / подстройка");
    text(adj, pad, 0, "ТОЧНОЕ ВРЕМЯ", 12, "Bold", "#757575");
    [["Начало смены", "a"], ["Конец смены", "b"]].forEach(function (r, i) {
      const ry = 26 + i * 48;
      const lab = text(adj, pad, ry + 10, r[0], 15, "Medium", "#3E2723");
      lab.name = "label";
      const bm = button(adj, w - pad - 2 * 110 - 10, ry, 110, 40, "− 1 час", "#FFFFFF", "#4E342E", 14, { radius: 10, stroke: "#BCAAA4" });
      const bp = button(adj, w - pad - 110, ry, 110, 40, "+ 1 час", "#FFFFFF", "#4E342E", 14, { radius: 10, stroke: "#BCAAA4" });
      on(bm.f, function () { return stepAct(r[1], -1); });
      on(bp.f, function () { return stepAct(r[1], 1); });
    });
    bindVisible(adj, "edit/on");
    y += 120 + 10;
    text(f, pad, y, "Для выходного время не задаётся — выберите «Выходной» или назначьте смену кнопками выше.", 12, "Regular", "#9E9E9E", { w: iw });
    y += 24;
    const bw = (iw - 12) / 2;
    const bc = button(f, pad, y, bw, 48, "Отмена", "#FFFFFF", "#4E342E", 15, { radius: 12, stroke: "#BCAAA4" });
    const bs = button(f, pad + bw + 12, y, bw, 48, "Сохранить", "#2E7D32", "#FFFFFF", 15, { radius: 12 });
    on(bc.f, closeOnly);
    on(bs.f, function () {
      const blocks = [];
      for (let ww = 0; ww < 4; ww++) {
        for (let s = 0; s < BASE.length; s++) {
          for (let d = 0; d < 7; d++) {
            blocks.push([cmp("EQUALS", X.r("edit/idx"), ww * 35 + s * 7 + d), [
              set(ck(ww, s, d, "a"), X.r("edit/a")),
              set(ck(ww, s, d, "b"), X.r("edit/b")),
              set(ck(ww, s, d, "t"), X.r("edit/label")),
              set(ck(ww, s, d, "c"), X.r("edit/color")),
            ]]);
          }
        }
      }
      return [
        cond(blocks),
        set("sched/msg", cc("Смена сохранена: ", X.r("edit/who"))),
        set("sched/banner", true),
        A.close(),
      ];
    });
    f.resize(w, y + 48 + pad);
    S.ovShift = f;
  })();

  // Клиенты
  S.ovWriteoff = modal("Списать бонусы", 480, "Списать бонусы?",
    ["Будет списано 4,00 BYN — весь доступный баланс.", "Сумма применится к текущему чеку как скидка."],
    [
      { label: "Отмена", primary: false, actions: closeOnly },
      {
        label: "Списать", primary: true,
        actions: function () {
          return [
            set("client/bonus", "0,00 BYN"),
            set("client/banner", true), set("client/msg", "Списано 4,00 BYN бонусов"),
            set("order/guestLine", "Гость: +375 29 123-45-67   ·   Серебряный   ·   Бонусы: 0,00 BYN   ·   Штампы: 4 из 6"),
            A.close(),
          ];
        },
      },
    ]);
  S.ovHist = modal("История операций", 520, "История операций",
    ["17.11.2026 · Покупка № 127 · +0,36 / −4,00 BYN",
     "15.11.2026 · Покупка № 311 · +0,33 BYN",
     "12.11.2026 · Покупка № 288 · +0,49 BYN",
     "09.11.2026 · Покупка № 145 · +0,59 BYN",
     "03.09.2026 · Регистрация · согласие на обработку данных"],
    [{ label: "Закрыть", primary: true, actions: closeOnly }]);
  S.ovEdit = modal("Редактирование клиента", 480, "Редактировать клиента",
    ["Имя: Алексей П.", "Телефон: +375 29 123-45-67", "Согласие на обработку данных: 03.09.2026"],
    [
      { label: "Отмена", primary: false, actions: closeOnly },
      {
        label: "Сохранить", primary: true,
        actions: function () {
          return [
            set("client/name", "Алексей Петров"),
            set("client/banner", true), set("client/msg", "Данные клиента сохранены"),
            A.close(),
          ];
        },
      },
    ]);

  // =====================================================
  // Подключение кликов (после того как все фреймы созданы)
  // =====================================================
  // Определяем, как этот Figma принимает ссылки на переменные в действиях
  async function probeAlias() {
    const n = figma.createFrame();
    figma.currentPage.appendChild(n);
    const cands = ["ALIAS", "VARIABLE_ALIAS"];
    for (let i = 0; i < cands.length; i++) {
      try {
        await n.setReactionsAsync([{
          trigger: { type: "ON_CLICK" },
          actions: [{
            type: "SET_VARIABLE", variableId: V.probe.id,
            variableValue: {
              type: "EXPRESSION", resolvedType: "FLOAT",
              value: {
                expressionFunction: "ADDITION",
                expressionArguments: [
                  { type: cands[i], resolvedType: "FLOAT", value: { type: "VARIABLE_ALIAS", id: V.probe.id } },
                  { type: "FLOAT", resolvedType: "FLOAT", value: 1 },
                ],
              },
            },
          }],
        }]);
        ALIAS_T = cands[i];
        n.remove();
        return true;
      } catch (e) {
        console.error("probe " + cands[i], e && e.message ? e.message : e);
      }
    }
    n.remove();
    return false;
  }
  const aliasOk = await probeAlias();

  let wireErrors = 0;
  for (let i = 0; i < wires.length; i++) {
    try {
      await wires[i].node.setReactionsAsync([{ trigger: { type: "ON_CLICK" }, actions: wires[i].fn() }]);
    } catch (e) {
      wireErrors++;
      console.error("reaction error [" + wires[i].node.name + "]", e && e.message ? e.message : e);
    }
  }

  // Стартовая точка прототипа
  try {
    page.flowStartingPoints = [{ nodeId: S.orderCoffee.id, name: "CoffeeFlow — старт (Заказ)" }];
  } catch (e) {
    console.error("flowStartingPoints", e);
  }

  const mains = [S.orderCoffee, S.orderTea, S.orderDessert, S.stock, S.req, S.sched, S.clients];
  figma.currentPage.selection = [S.orderCoffee];
  figma.viewport.scrollAndZoomIntoView(mains);

  let msg = "Готово! Нажмите ▶ Present (правый верхний угол), чтобы кликать по прототипу.";
  if (wireErrors || bindErrors || !aliasOk) {
    msg = "Макеты созданы, но были ошибки (кликов: " + wireErrors + ", переменных: " + bindErrors +
      (aliasOk ? "" : ", формат ссылок на переменные не принят") +
      "). Подробности — в консоли (Plugins → Development → Open console).";
  }
  figma.closePlugin(msg);
})();
