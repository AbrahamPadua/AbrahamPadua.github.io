// Blender is the editable master. --from-blender converts its Bound edges
// into the compact set of geometry measurements used by the renderer.
// --base is a separate starting point for sculpting a new working copy.
// The optional lighting studies are offline only. See assets/sculpture.
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const inStudio = process.argv.includes('--from-blender');
if (!inStudio && !process.argv.includes('--base')) throw Error('Supply --from-blender or --base');
const edited = inStudio ? await readFile('.impeccable/build/profiles.bin') : null;

const rows = 128;
const count = 126,
  stems = 27,
  fans = 28;
if (edited && edited.length !== (count + stems + fans + 3) * (rows + 1) * 8)
  throw Error('Unexpected profile count');
function control(sheet, j, guide) {
  if (!edited) return guide();
  const k = 8 * (sheet * (rows + 1) + j);
  return Array.from({ length: 4 }, (_, c) => edited.readInt16LE(k + 2 * c) / 16);
}
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => {
  const f = clamp((x - a) / (b - a));
  return f * f * (3 - 2 * f);
};
const { sin, cos, sqrt, PI, exp } = Math;
const bell = (x, r) => exp(-((x / r) ** 2));

// Hermite interpolation through hand-placed guides. The derivatives
// account for unequal distances between consecutive control points.
function curve(nodes) {
  const tangent = nodes.map((_, i) => {
    const a = nodes[Math.max(0, i - 1)],
      b = nodes[Math.min(nodes.length - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (x) => {
    let j = 0;
    while (j < nodes.length - 2 && nodes[j + 1][0] < x) j++;
    const [a, l] = nodes[j],
      [b, r] = nodes[j + 1],
      t = clamp((x - a) / (b - a));
    return (
      l +
      (r - l) * t * t * (3 - 2 * t) +
      (b - a) * t * (1 - t) * ((1 - t) * tangent[j] - t * tangent[j + 1])
    );
  };
}

// prettier-ignore
const crown=curve([
  [167,494],[182,452],[212,370],[227,334],[251,301],[286,255],[327,212],[377,177],
  [408,154],[462,127],[509,106],[552,85],[601,74],[639,59],[669,45],[716,53],
  [776,31],[821,37],[856,48],[881,36],[930,27],[977,36],[1031,62],[1094,88],
  [1135,112],[1189,152],[1235,187],[1280,236],[1323,304],[1350,353],
  [1388,413],[1402,451],[1419,502],
]);
// prettier-ignore
const lower=curve([
  [167,536],[186,584],[221,640],[255,668],[315,695],[392,685],[426,704],[462,700],
  [481,718],[507,747],[565,772],[606,782],[653,773],[687,749],[718,729],
  [771,720],[822,712],[897,716],[955,701],[1002,683],[1051,656],[1110,618],
  [1165,596],[1210,586],[1242,590],[1293,630],[1346,663],[1377,638],[1404,594],[1419,520],
]);

// Curves are laid out at the plate camera's scale. The first bank of
// each groove recedes, the second curls out over the hollow. Both are
// part of the same continuous contour on every sheet they pass through.
function groove(depth, radius, ...path) {
  const points = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[i],
      c = path[i + 1],
      d = path[Math.min(i + 2, path.length - 1)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 5);
    for (let j = 0; j < steps; j++) {
      const t = j / steps,
        u = 1 - t;
      points.push(
        b.map(
          (v, k) =>
            v + (c[k] - v) * t * t * (3 - 2 * t) + 0.5 * t * u * ((c[k] - a[k]) * u - (d[k] - b[k]) * t),
        ),
      );
    }
  }
  points.push(path.at(-1));
  let length = 0;
  const line = points.slice(1).map(([x, y], j) => {
    const [x0, y0] = points[j];
    const dx = x - x0,
      dy = y - y0,
      len = Math.hypot(dx, dy);
    const u = dx / len,
      v = dy / len;
    length += len;
    return { x: x0, y: y0, u, v, len, s: length - len };
  });
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const l = Math.min(...xs) - radius * 3.4,
    r = Math.max(...xs) + radius * 3.4;
  const t = Math.min(...ys) - radius * 3.4,
    b = Math.max(...ys) + radius * 3.4;
  return (x, y, p) => {
    if (x < l || x > r || y < t || y > b) return;
    let best = (radius * 3.4) ** 2,
      side,
      angle,
      place;
    for (const a of line) {
      const dx = x - a.x,
        dy = y - a.y;
      const along = clamp(dx * a.u + dy * a.v, 0, a.len);
      const dist = (dx - along * a.u) ** 2 + (dy - along * a.v) ** 2;
      if (dist < best) {
        best = dist;
        side = dx * -a.v + dy * a.u;
        angle = a;
        place = along + a.s;
      }
    }
    if (!angle) return;
    const q = (sqrt(best) / radius) * (side < 0 ? -1 : 1);
    const w = smooth(0, Math.min(radius * 2.4, 0.38 * length), Math.min(place, length - place));
    const trough = depth * w * bell(q, q < 0 ? 1.08 : 0.71);
    const roll = depth * w * bell(q - 0.97, 1.19);
    const lip = 0.068 * trough - 0.074 * roll;
    p.recess += trough;
    p.rise += roll;
    p.dy += lip * angle.u;
    p.dx -= lip * angle.v;
  };
}

// prettier-ignore
const banks=[
  groove(116,27,[504,755],[507,664],[527,597],[567,549],[634,505],[712,450],[808,388],[873,356],[936,338],[968,316],[1003,266],[1047,249],[1087,248],[1128,204]),
  groove(98,24,[416,532],[452,486],[477,436],[511,383],[538,336],[565,314],[623,319],[653,304],[687,265],[734,240],[781,244],[804,257],[815,215],[843,172],[853,118]),
  groove(98,26,[569,782],[615,697],[655,657],[697,586],[733,554],[796,541],[817,510],[838,478],[896,469],[946,483],[972,431],[1018,391],[1060,357],[1113,334],[1164,345],[1200,393]),
  groove(103,23,[652,775],[683,721],[729,680],[807,651],[861,616],[916,588],[995,570],[1065,537],[1131,489],[1199,476],[1231,493],[1277,530],[1340,612],[1375,655]),
  groove(67,18,[820,683],[886,652],[923,598],[976,558],[1016,539]),
  groove(72,23,[318,401],[355,324],[410,240],[457,211],[507,194],[558,194],[600,181],[638,152],[695,126],[751,97],[783,77]),
  groove(56,15,[426,304],[474,261],[527,237],[550,239],[578,222],[623,200]),
  groove(67,16,[479,218],[522,181],[567,132],[631,104],[665,92],[725,69],[786,65],[853,48]),
  groove(59,13,[383,200],[432,172],[495,153],[567,115],[628,83],[703,49]),
  groove(53,15,[214,447],[254,386],[292,367],[329,346],[372,282],[405,225]),
  groove(62,21,[176,556],[218,543],[268,515],[295,482],[314,425],[365,386],[398,350]),
  groove(74,17,[176,587],[222,558],[267,535],[304,558],[353,589],[396,601],[447,661]),
  groove(68,19,[176,649],[229,631],[276,632],[339,670],[394,690],[443,700]),
  groove(72,15,[692,188],[740,141],[763,103],[817,80],[860,54],[904,30]),
  groove(84,22,[800,132],[847,120],[887,127],[913,97],[927,75],[921,40],[935,11]),
  groove(99,24,[873,278],[906,235],[965,201],[1013,194],[1043,222],[1030,247],[1009,262]),
  groove(72,21,[864,129],[925,89],[968,109],[1011,136],[1070,129],[1131,144],[1198,180],[1277,237]),
  groove(79,20,[1009,126],[1067,173],[1119,184],[1187,198],[1239,222],[1306,265]),
  groove(88,23,[1118,346],[1143,302],[1180,275],[1220,279],[1249,326],[1298,370],[1363,428],[1416,513]),
  groove(82,19,[1182,345],[1217,398],[1266,426],[1328,463],[1378,532],[1408,588]),
  groove(52,14,[1222,332],[1281,323],[1315,317],[1369,374]),
];

// Integrating the directional relief of the unprinted reference defines
// the first cut. Blender exports bypass the entire guide-fitting process.
const study = inStudio
  ? null
  : await (await import('./contour-study.mjs')).readStudy(process.argv.slice(3));

function cortex(i, v) {
  const { contour, trace, recarve, refine, finish } = study;
  const n = i + 0.5;
  const u = n / count;
  const center = 161 + 1251 * u;
  const t = 0.5 - 0.5 * cos(PI * v);
  let x = center,
    y;
  const outer = smooth(161, 274, center) * smooth(1412, 1280, center);
  const anchor = Math.min(...guides.map((g) => Math.abs(n - g.at)));
  const flex = smooth(0.5, 6, anchor);
  const ramp = sin(PI * v) ** 0.65;
  for (let j = 0; j < 4; j++) {
    const top =
        crown(x) -
        9 * bell(x - 387, 36) +
        15 * bell(x - 469, 31) +
        44 * bell(x - 298, 114) +
        6.3 * bell(x - 408, 100) -
        8 * bell(x - 807, 113),
      bottom = lower(x) - 11 * bell(x - 482, 68) + 7.8 * bell(x - 612, 110);
    y = top + (bottom - top) * t;
    const [a, m, b] = guides.map((g) => g.x(y));
    x = curve([
      [0, 161],
      [13, 282],
      [27, a],
      [39, 555],
      [57, m],
      [71, 876],
      [86, b],
      [103, 1218],
      [126, 1412],
    ])(n);
    x +=
      outer *
      flex *
      (4.4 * sin(y * 0.017 + 0.19 * i) + 3.6 * sin(y * 0.035 - 0.117 * i) + 2.2 * cos(6.6 * v + 0.75 * i)) *
      ramp;
  }
  const p = { recess: 0, rise: 0, dx: 0, dy: 0 };
  for (const bank of banks) bank(x, y - 3, p);
  const section = sqrt(Math.max(0, 1 - ((center - 788) / 627) ** 2));
  const h = (83 + 262 * section) * ramp;
  const w = outer * smooth(0, 0.49, ramp);
  const hollow = 146 * Math.tanh(p.recess / 146);
  const rise = 64 * Math.tanh(p.rise / 159);
  // Estimate the registration of the fore-edge in the original plate.
  // This stays fixed while the live spread and hover width can vary.
  const against =
    51 *
    (i < 27 ? -0.5 : 0.5) *
    exp(-0.034 * (Math.abs(n - 27) - 0.5)) *
    (1 - smooth(0.66, 0.99, t)) *
    (0.92 + 0.14 * sin(13.2 * t + 0.7) + 0.13 * sin(34 * t));
  const field = contour(x + against - 3, y - 1);
  const mask = outer * smooth(0, 0.58, ramp);
  const slope = 0.255 * (rise - hollow) * w + 0.97 * field * mask + mask * recarve(x + against, y);

  // Roll the ends of the long banks forward into the light.
  const mx = x + against;
  let bankFace = 0,
    exposure = 0;
  for (const [cx, cy, r, lean] of [
    [518, 647, 93, -0.26],
    [812, 229, 58, -0.16],
    [837, 522, 51, -0.2],
    [1033, 398, 65, -0.2],
    [969, 501, 49, -0.24],
    [541, 170, 40, -0.49],
    [1143, 330, 52, -0.34],
    [901, 121, 37, -0.28],
  ]) {
    const offset = mx - cx - lean * (y - cy);
    const tall = bell(y - cy, r);
    exposure += tall * (bell(offset - 13, 21) - 0.95 * bell(offset + 18, 14));
    bankFace += tall * bell(offset, 19);
  }
  const z = h + slope + 43 * exposure;
  const hook =
    bell(x - 519, 25) * bell(y - 608, 111) +
    bell(x - 812, 24) * bell(y - 221, 68) +
    bell(x - 1039, 26) * bell(y - 392, 95) +
    bell(x - 840, 22) * bell(y - 518, 45);
  x += flex * (0.14 * slope + w * (0.23 * p.dx + 6 * hook + 13 * bankFace + 0.795 * trace(mx, y)));
  y += w * (0.91 * p.dy) - 0.123 * slope + 2 * sin(i * 0.84 + 7 * v) + 0.84 * cos(0.28 * i - 11 * v);
  const end = Math.min(v, 1 - v);
  const vertical = smooth(161, 309, center) * smooth(1413, 1279, center);
  x -= vertical * (10 + 9 * smooth(630, 987, center)) * exp(-end / 0.061);
  y += vertical * (v < 0.5 ? 1 : -1) * (41 * exp(-end / 0.045) - 13);
  x += 10.3 * bell(center - 164, 28) - 7 * bell(center - 1410, 27);

  x += 12.4 * bell(n - 26.5, 2.7) * (1 - smooth(628, 697, y));
  x +=
    4.4 * bell(n - 26.5, 1.9) * bell(y - 535, 109) +
    8.4 * bell(n - 26.5, 2.5) * bell(y - 233, 112) +
    8 * bell(n - 26.5, 2.5) * bell(y - 192, 46) +
    3.4 * bell(n - 26.5, 2.4) * bell(y - 343, 83);
  x += 8.7 * bell(center - 1405, 14) * sin(PI * v);
  x += 8 * bell(center - 1347, 56) * ramp;
  x += 3.4 * bell(n - 26.5, 2.4) * bell(y - 655, 33);
  x += (2 - 8 * smooth(530, 652, y)) * bell(center - 175, 39) * ramp;

  // Turn the narrow tips of the crown into the light.
  const topLip = bell(v - 0.071, 0.049) * bell(i - 86, 8);
  x += topLip * (v - 0.071) * 218;
  y -= topLip;
  // Give the fore-edges room to fall away on both sides of the hook.
  const near = bell(y - 193, 88);
  y -= 7 * bell(i - 21, 3.1) * near;
  if (i > 26) {
    x += 0.48 * near * smooth(37, 32, i) * (guides[0].x(y) + 3 + 8.1 * (i - 27) - x);
    x += bell(i - 29, 2.8) * bell(y - 475, 118) * (1.8 * sin(i) + 4);
  }
  let contourZ = z + refine(x + against, y) * mask * smooth(425, 520, x);
  // Open a wider face on the leading sheet at the ends of the grooves.
  for (const [index, cy, r, tilt] of [
    [36, 641, 94, -0.27],
    [65, 240, 62, -0.13],
    [67, 541, 48, -0.05],
    [90, 394, 61, 0.12],
    [96, 339, 41, -0.14],
    [42, 178, 40, -0.1],
  ]) {
    const k = i - index;
    if (k < -6 || k > 7) continue;
    const region = bell(y - cy, r);
    const cap = region * (index === 36 ? 1.1 : 0.8);
    contourZ += 0.77 * cap * ((k >= 0 ? 97 : -38) * bell(k, k < 0 ? 2.2 : 2.65));
    x +=
      0.71 * cap * (bell(k, 3.2) * tilt * (y - cy) + 12.1 * bell(k - 0.9, 2.36) - 8.9 * bell(k + 2, 2.1));
  }
  x += bell(x - 342, 86) * bell(y - 355, 232) * sin(y * 0.036) * 4;
  contourZ +=
    0.16 *
    smooth(389, 308, x) *
    w *
    (0.25 * (rise - hollow) +
      0.2 * field +
      60 * bell(y - 348, 35) * bell(x - 313, 104) -
      47 * bell(y - 392, 27) * bell(x - 315, 96));

  contourZ +=
    bell(i - 31, 4.72) * (40 * bell(y - 207, 24) - 32 * bell(y - 225, 18) + 21 * bell(y - 262, 19));
  contourZ += finish(x + against, y) * mask * (1 - bell(x - 407, 55));
  return [x, y, contourZ, Math.max(10, contourZ + 0.88 * h + 10 + 29 * near * bell(i - 23, 5))];
}

function stem(i, v) {
  const base = 675 + 10.35 * i;
  const t = 0.5 - 0.5 * cos(PI * v);
  const top = lower(base) - 47 - 6 * sin(i * 0.12);
  const tip = curve([
    [669, 741],
    [730, 771],
    [800, 810],
    [847, 866],
    [879, 927],
    [906, 950],
    [946, 958],
  ]);
  const bottom = tip(base) - 2.4 * sin(0.72 * i) + 3.8 * bell(i - 16, 4.1);
  const y = top + (bottom - top) * t;
  const x =
    base +
    26 * smooth(742, 937, base) * (0.74 + 0.26 * t) +
    0.115 * (y - top) -
    22 * sin(t * PI + i / 74) +
    3 * sin(t * 6.3 + i * 0.32) +
    15 * smooth(893, 944, base) * bell(y - 750, 72) -
    // Keep the shared edge clear of a local turn in either stack.
    14 * bell(base - 883, 57) * smooth(841, 946, y);
  const r = sqrt(Math.max(0.05, 1 - ((i - 15) / 17) ** 2));
  const depth = (71 + 60 * r) * Math.pow(sin(PI * v), 0.77);
  const z = -33 + depth + 11 * sin(t * 4.8 - i * 0.12) - 16 * bell(t - 0.23, 0.168);
  return [x, y, z, Math.max(10, depth * 2 + 21 * t)];
}

// One measured rail per leaf. Upper rails run down to the crease and
// the lower set opens out from there in the opposite order. Each pair
// starts at a common pin. Their tips follow different paths around the rim.
// prettier-ignore
const rays=[
  [[964,735],[967,722],[962,702],[990,667],[1031,625],[1090,597],[1140,588],[1160,584],[1152,597]],
  [[971,739],[973,725],[968,703],[996,666],[1045,624],[1111,595],[1153,582],[1196,579],[1182,592]],
  [[978,744],[984,726],[975,703],[1009,663],[1059,619],[1121,599],[1187,582],[1211,587],[1198,601]],
  [[987,751],[993,728],[985,701],[1019,663],[1068,625],[1135,601],[1190,583],[1232,590],[1222,603]],
  [[996,757],[1004,729],[995,707],[1018,666],[1075,624],[1141,610],[1198,586],[1250,600],[1237,617]],
  [[1006,761],[1016,726],[1009,701],[1035,659],[1081,628],[1148,609],[1215,589],[1264,607],[1252,621]],
  [[1015,764],[1029,725],[1022,697],[1046,656],[1097,625],[1162,610],[1220,606],[1277,616],[1266,626]],
  [[1026,763],[1043,724],[1038,701],[1061,658],[1110,631],[1168,623],[1234,611],[1287,627],[1273,638]],
  [[1035,762],[1055,721],[1053,697],[1077,657],[1119,641],[1184,628],[1246,618],[1297,638],[1286,649]],
  [[1045,760],[1069,720],[1068,701],[1091,668],[1138,648],[1194,637],[1250,630],[1303,643],[1294,658]],
  [[1053,759],[1081,718],[1083,695],[1102,673],[1147,655],[1207,645],[1268,640],[1308,655],[1300,662]],
  [[1060,757],[1093,718],[1100,697],[1126,676],[1167,666],[1227,657],[1283,653],[1311,666],[1300,676]],
  [[1066,754],[1098,725],[1117,702],[1139,688],[1182,690],[1226,682],[1282,673],[1313,680],[1304,688]],
  [[1071,752],[1099,736],[1122,720],[1143,710],[1184,707],[1238,710],[1296,697],[1315,696],[1304,707]],
  [[1071,752],[1099,736],[1122,720],[1143,710],[1184,707],[1238,710],[1296,697],[1315,696],[1304,707]],
  [[1066,754],[1096,742],[1118,732],[1145,724],[1184,723],[1235,726],[1294,713],[1313,712],[1300,705]],
  [[1060,757],[1083,749],[1116,737],[1140,730],[1176,730],[1224,736],[1284,730],[1309,728],[1298,717]],
  [[1053,759],[1077,754],[1105,747],[1138,737],[1175,739],[1225,746],[1287,742],[1307,740],[1297,729]],
  [[1045,760],[1067,760],[1097,754],[1135,746],[1178,750],[1224,759],[1271,757],[1301,751],[1292,741]],
  [[1035,762],[1060,765],[1090,762],[1124,757],[1168,762],[1221,774],[1274,773],[1294,764],[1284,754]],
  [[1026,763],[1046,768],[1079,770],[1117,770],[1164,784],[1210,794],[1259,792],[1285,780],[1277,769]],
  [[1015,764],[1038,772],[1065,779],[1107,790],[1163,805],[1203,818],[1250,814],[1275,795],[1261,782]],
  [[1006,761],[1024,774],[1051,786],[1098,807],[1148,830],[1203,836],[1245,828],[1263,809],[1253,800]],
  [[996,757],[1011,772],[1039,791],[1080,815],[1129,836],[1180,850],[1228,843],[1252,825],[1240,811]],
  [[987,751],[1003,773],[1031,805],[1079,834],[1137,851],[1174,859],[1210,856],[1237,830],[1224,818]],
  [[978,744],[993,771],[1013,798],[1051,825],[1103,851],[1144,866],[1184,863],[1218,845],[1209,829]],
  [[971,739],[982,766],[1000,796],[1033,822],[1080,850],[1126,865],[1164,866],[1190,855],[1182,837]],
  [[964,735],[971,761],[985,786],[1014,814],[1053,843],[1101,857],[1136,861],[1168,858],[1164,846]]
];

// Sample densely at the hinge and the tight return around the free end.
const railKnots = [0, 0.11, 0.19, 0.31, 0.49, 0.69, 0.85, 0.952, 1];
const rails = rays.map((line) => [0, 1].map((d) => curve(line.map((p, j) => [railKnots[j], p[d]]))));
function fan(i, v) {
  const u = 0.5 - 0.5 * cos(PI * v);
  const a = Math.min(i, fans - 1 - i) / (fans / 2 - 1);
  const upper = i < fans / 2;
  const [px, py] = rails[i];
  const ease = smooth(0.04, 0.29, u) * (1 - smooth(0.92, 1, a));
  const depth = sin(PI * v) ** 0.78;
  const spine = -41 + 153 * a + 15 * sin(a * PI);
  // The two middle faces almost touch. A little clearance keeps their
  // cut edges visible from either side while the paper is at rest.
  const z =
    spine +
    depth * (57 + 11 * a) +
    ease * 2.7 * sin(6 * u + 4 * a) -
    84 * smooth(0.865, 1, u) -
    31 * (1 - a) * smooth(0.21, 0.82, u) -
    (i === fans / 2 ? 4 : 0);
  let x = px(u) + ease * 1.6 * sin(i * 1.52 + 12 * u);
  let y = py(u) + ease * (1.2 * sin(i * 1.08 + 11 * u) + 0.94 * cos(19 * u + i * 0.69));
  if (i === fans / 2) y -= 0.65 * smooth(0, 0.26, u);
  if (upper) {
    y -= 18 * bell(a - 0.27, 0.18) * smooth(0.35, 0.84, u);
    x += 2.5 * bell(u - 0.11, 0.058) * bell(a - 0.41, 0.33);
    y += 10.8 * bell(u - 0.735, 0.17) * bell(a - 0.869, 0.1);
    x -= 4.9 * bell(u - 0.195, 0.11) * bell(a - 0.56, 0.28);
  }
  y += 0.86 * ease * cos(15 * u + i * 2.32);
  x += 2.3 * ease * bell(u - 0.69, 0.25) * sin(i * 0.92 + 8 * u);
  x -= (1.6 + 6.2 * bell(a - 0.48, 0.32)) * bell(u - 0.03, 0.057);
  y += (upper ? 1 : -1) * bell(a - 0.39, 0.38) * bell(u - 0.107, 0.097) * 3;
  if (!upper)
    y +=
      3.6 * bell(a - 0.43, 0.25) * bell(u - 0.32, 0.26) -
      8.9 * bell(a - 0.76, 0.21) * bell(u - 0.767, 0.125);
  return [x, y, z, 136 + 101 * depth - 69 * smooth(0.83, 1, u)];
}

// The orange leaves are indexed into the same binding. Their three
// illustrated margins are hand cut to fit the corresponding page.
// prettier-ignore
const marks=[
  [[500,109],[489,138],[483,172],[485,202],[458,232],[432,265],[420,302],[422,338],[417,363],[399,387],[393,420],[389,452],[386,480],[397,509],[400,539],[409,573],[421,602],[432,631],[433,661],[431,686],[430,711]],
  [[741,32],[737,71],[729,110],[723,148],[723,186],[728,222],[736,259],[742,297],[743,335],[739,373],[735,410],[732,447],[731,484],[730,521],[728,558],[726,596],[727,633],[732,672],[739,713],[744,753],[743,791]],
  [[1062,66],[1052,101],[1043,136],[1039,175],[1040,216],[1042,257],[1043,298],[1042,338],[1040,378],[1040,418],[1040,459],[1037,498],[1030,534],[1021,571],[1013,607],[1011,645],[1015,689],[1021,733],[1024,775],[1022,815],[1016,852]],
];

const guides = marks.map((mark, j) => ({
  at: [27, 57, 86][j],
  x: curve(mark.map(([x, y]) => [y, x])),
}));
const profiles = [];
function add(n, shape) {
  const start = profiles.length;
  for (let i = 0; i < n; i++)
    profiles.push(
      Array.from({ length: rows + 1 }, (_, j) => control(start + i, j, () => shape(i, j / rows))),
    );
  // Ease the bends over adjoining rows of the same sheet only. The
  // return edge stays put as the cut turns over the brow.
  if (n === count && !inStudio)
    for (let i = 0; i < n; i++) {
      const strip = profiles[i];
      const buffer = strip.map((a) => a.slice());
      for (let j = 2; j < rows - 1; j++) {
        const p = strip[j],
          a = buffer[j - 2],
          b = buffer[j + 2],
          c = buffer[j];
        const rise = b[2] - a[2];
        const angle =
          Math.tanh(rise / 64) *
          smooth(0, 0.66, sin((PI * j) / rows)) *
          smooth(0.4, 3, Math.min(...guides.map((g) => Math.abs(g.at - i - 0.5))));
        const strength = smooth(324, 511, p[0]) * smooth(1400, 1220, p[0]);
        p[0] += strength * (-3.4 * angle - 1.81 * Math.max(0, -angle));

        p[2] = 0.8 * c[2] + 0.08 * (buffer[j - 1][2] + buffer[j + 1][2]) + 0.02 * (a[2] + b[2]);
        p[3] += p[2] - c[2];
        for (let k = 0; k < 2; k++)
          p[k] +=
            0.243 * (buffer[j - 1][k] + buffer[j + 1][k] - 2 * c[k]) + 0.059 * (a[k] + b[k] - 2 * c[k]);
      }
    }
  // The long diagonal lip curls over the preceding bank. Register its
  // bend to the strongest rise on each cut, preserving differences in pitch.
  if (!inStudio && n === count) {
    const ledge = curve([
      [518, 615],
      [570, 552],
      [647, 507],
      [720, 464],
      [800, 413],
      [874, 378],
      [942, 351],
      [991, 310],
    ]);
    // Registration across leaves, then the cross section of a single rolled lip.
    const station = curve([
      [37, 515],
      [43, 569],
      [48, 626],
      [54, 686],
      [59, 739],
      [64, 793],
      [68, 836],
      [72, 881],
      [77, 932],
      [82, 989],
    ]);
    const roll = curve([
      [-5, -5],
      [-3, -8],
      [-1.8, -9.8],
      [-1, -8.8],
      [0, -5.3],
      [1, 0.6],
      [2, 6.4],
      [3, 10.6],
      [4, 13.3],
      [6, 14],
      [8, 12],
    ]);
    for (let i = 37; i < 82; i++) {
      const strip = profiles[i];
      const span = smooth(37, 43, i) * smooth(82, 76, i);
      let moment = 0,
        weight = 0;
      for (let j = 2; j < rows - 1; j++) {
        const [x, y] = strip[j];
        const rise = Math.max(0, strip[j + 2][2] - strip[j - 2][2]);
        const w = bell(y - ledge(x), 34) * rise * rise;
        weight += w;
        moment += j * w;
      }
      if (weight < 1) continue;
      const crest = moment / weight;
      const sample = curve(strip.map((p, j) => [j, p[2]]));
      const spread = curve(strip.map((p, j) => [j, p[0]]));
      const mid = spread(crest);

      const centre = 0.47 * mid + 0.53 * station(i);
      const bend = 1.1 + 0.11 * sin(i * 0.49) + 0.08 * cos(i * 0.91);

      for (let j = 0; j <= rows; j++) {
        const q = j - crest;
        const lift = span * bell(q - 0.74, 3.65);

        const shoulder = bell(q + 2.14, 2.25);
        const lip = bell(q - 2.45, 2.45);
        strip[j][0] += span * (-0.55 * (lip - shoulder)) - 3.5 * lift;
        strip[j][1] += span * 6.75 * (lip - shoulder);
        strip[j][1] -= 2.5 * lift;
        // The cut turns first. The high point of the face follows it.
        const relax = span * (1 - smooth(1.9, 6.25, Math.abs(q - 0.88)));
        strip[j][0] += relax * (centre + bend * roll(q) - strip[j][0]);
        const hook = span * (0.89 + 0.097 * sin(0.53 * i) + 0.07 * cos(0.92 * i));
        strip[j][1] += hook * (4.5 * bell(q + 0.78, 1.43) - 19 * bell(q - 1.68, 2.34));
        const depth =
          span * (sample(j - 1.57 * bell(q - 2.12, 4.3)) - strip[j][2] + 8 * bell(q - 1.2, 3.45));
        strip[j][2] += depth;
        strip[j][3] += depth;
      }
    }
  }
  // Ease smaller banks independently. Spare the long diagonal and the
  // printed insert where the previous two operations already shape the lip.
  if (!inStudio && n === count) {
    for (let i = 4; i < count - 4; i++) {
      const line = profiles[i];
      const before = line.map((p) => p[2]);
      for (let j = 8; j < rows - 8; j++) {
        const [x, y] = line[j];
        const rise = before[j + 1] - before[j - 4];
        const w =
          smooth(15, 125, rise) *
          (1 - bell(y - (944 - 0.664 * x), 68)) *
          smooth(3, 9, Math.abs(i - 26.5)) *
          smooth(9, 26, j) *
          smooth(rows - 8, rows - 21, j);
        line[j][1] -= w * 8;
        line[j][0] -= w * 2.8;
        const depth = (before[j - 1] - before[j]) * 0.47 * w;
        line[j][2] += depth;
        line[j][3] += depth;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const leaf = profiles[start + i];
    for (let j = 0; j <= rows; j++) {
      const p = leaf[j];
      const prev = profiles[start + Math.max(0, i - 1)][j],
        next = profiles[start + Math.min(n - 1, i + 1)][j];
      const a = leaf[Math.max(j - 1, 0)],
        b = leaf[Math.min(rows, j + 1)];
      // Normals of the swept envelope carry broad studio illumination.
      const l = [next[0] - prev[0], prev[1] - next[1], next[2] - prev[2]];
      const d = [b[0] - a[0], a[1] - b[1], b[2] - a[2]];
      const normal = [d[1] * l[2] - d[2] * l[1], d[2] * l[0] - d[0] * l[2], d[0] * l[1] - d[1] * l[0]];
      const len = Math.max(0.001, Math.hypot(...normal)) * (n !== count && normal[2] < 0 ? -1 : 1);
      p.push(...normal.map((c) => c / len), 1);
    }
  }
}
add(count, cortex);
add(stems, stem);
add(fans, fan);

// Horizon visibility on the actual three stacks. A deep groove sees less
// of the dome than a crest. Store a scalar fraction of open sky. The GL
// material evaluates the key, grazing light and page contact at draw time.
function horizon(surfaces) {
  const size = 85,
    bins = new Map();
  for (const line of surfaces)
    for (const p of line) {
      const cell = Math.floor(p[0] / size) * 64 + Math.floor(p[1] / size);
      if (!bins.has(cell)) bins.set(cell, []);
      bins.get(cell).push(p);
    }
  const slices = 20;
  const sky = new Float32Array(slices);
  for (const [cell, line] of bins) {
    const near = [];
    for (let ix = -2; ix <= 2; ix++)
      for (let iy = -2; iy <= 2; iy++) for (const q of bins.get(cell + ix * 64 + iy) ?? []) near.push(q);
    for (const p of line) {
      sky.fill(0);
      for (const q of near) {
        const dz = q[2] - p[2];
        if (dz < 1) continue;
        const dx = q[0] - p[0],
          dy = q[1] - p[1];
        const d2 = dx * dx + dy * dy;
        if (d2 > 24000) continue;
        const cast = ((dz * dz) / (d2 + dz * dz + 60)) * (1 - d2 / 24000);
        const k = (slices + Math.round((Math.atan2(dy, dx) * slices) / (2 * PI))) % slices;
        if (cast > sky[k]) sky[k] = cast;
      }
      let occlusion = 0;
      for (let k = 0; k < slices; k++)
        occlusion += sky[k] * (1 - 0.44 * sin((2 * PI * k) / slices) - 0.23 * cos((2 * PI * k) / slices));
      p[7] = clamp(1 - occlusion / slices, 0.14, 1);
    }
  }
}
horizon(profiles);
for (const [index, mark] of marks.entries()) {
  const x = curve(mark.map(([p], i) => [i / 20, p]));
  const y = curve(mark.map(([, p], i) => [i / 20, p]));
  profiles.push(
    Array.from({ length: rows + 1 }, (_, j) => {
      const v = j / rows;
      const [px, py] = control(profiles.length, j, () => [x(v), y(v)]);
      let z = 3 + 321 * sin(PI * v) ** 0.54;
      if (index === 0) {
        // A hooked bank can overhang several intervening cuts. Follow
        // the highest edge in reach of the opening, including the tips
        // that swing in from the far side when a local turn releases.
        // Fall away quadratically at the limits of this footprint.
        z = 8;
        const binding = guides[index].at;
        for (let sheet = binding - 8; sheet < binding + 8; sheet++)
          for (const p of profiles[sheet]) {
            const dx = Math.max(0, Math.abs(p[0] - px) - 42);
            const dy = Math.max(0, Math.abs(p[1] - py) - 12);
            z = Math.max(z, p[2] - (dx * dx + dy * dy) * 0.047);
          }
        // Camber over the hooked shoulder leaves room for the local lift.
        z += 18 * bell(py - 265, 101);
      }
      return [px, py, z, 38 + z * 1.95, 0, 0, 1, 1];
    }),
  );
}
const data = new Int16Array(4 + profiles.length * (rows + 1) * 8);
data.set([2, rows, stems, fans]);
let k = 4;
for (const profile of profiles)
  for (const p of profile) {
    for (let i = 0; i < 8; i++) {
      const value = Math.round((i < 4 ? 16 : 2048) * p[i]);
      if (!Number.isFinite(value) || Math.abs(value) > 32767 || (i === 3 && value < 128))
        throw Error('Invalid sheet measurement ' + k);
      data[k++] = value;
    }
  }
// Run the expensive separation pass at export time. The production
// asset is replaced only after both resolutions have been fitted.
execFileSync(process.execPath, ['--experimental-strip-types', 'scripts/fit-sheets.mjs'], {
  input: new Uint8Array(data.buffer),
  stdio: ['pipe', 'inherit', 'inherit'],
});
console.log(profiles.length, 'profiles of', rows + 1, '3D points,', data.byteLength, 'bytes');
