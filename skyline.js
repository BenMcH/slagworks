// A small illustrated panorama. Only mounted while the map or city sheet is open.
export function skyline(a, data, idx) {
  const stages = data.projects.map(([, x, y]) => a[idx(x, y) + 8]);
  const [rail, foundry, pier, tower] = stages;
  const repeat = (n, fn) => Array.from({ length: n }, (_, j) => fn(j)).join("");
  const windows = (x, y, n, m, on) =>
    repeat(m, (j) =>
      repeat(
        n,
        (i) =>
          '<rect x="' +
          (x + i * 7) +
          '" y="' +
          (y + j * 8) +
          '" width="4" height="4" fill="' +
          (on && (i + j * 3) % 5 ? "#ffd47a" : "#405764") +
          '"/>',
      ),
    );
  const span = (x, h, w, c) =>
    '<rect x="' +
    x +
    '" y="' +
    (138 - h) +
    '" width="' +
    w +
    '" height="' +
    h +
    '" fill="' +
    c +
    '"/>';
  const train =
    rail === 4
      ? '<g><animateTransform attributeName="transform" type="translate" values="-135 0;600 0" dur="13s" repeatCount="indefinite"/>' +
        repeat(
          3,
          (i) =>
            '<g transform="translate(' +
            i * 39 +
            ' 0)"><path fill="#eb7041" d="M0 103V90h31l6 8v5Z"/><path stroke="#ffcb61" stroke-width="2" d="M0 100h35"/>' +
            windows(4, 93, 4, 1, true) +
            "</g>",
        ) +
        "</g>"
      : "";
  return `<svg class="skyline" viewBox="0 0 560 178" role="img" aria-label="Yard skyline with ${a[8]} restored districts">
 <defs><linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#384964"/><stop offset=".65" stop-color="#df8371"/><stop offset="1" stop-color="#ffcf88"/></linearGradient></defs>
 <path fill="url(#dusk)" d="M0 0h560v178H0z"/>
 <circle cx="387" cy="90" r="43" fill="#ffda92"/>
 ${repeat(28, (i) => '<circle fill="#ffebbf" cx="' + ((i * 113) % 557) + '" cy="' + ((i * i * 37) % 55) + '" r=".9"/>')}
 <path fill="#926378" d="M0 87l77-28 62 32 105-25 60 21 42-21 54 44 80-44 80 26v52H0z"/>
 ${repeat(38, (i) => span(i * 15, 22 + ((i * i * 7) % 43), 18, "#625469"))}
 ${repeat(26, (i) => span(i * 22, 16 + ((i * i * 11) % 30), 23, "#394355") + windows(i * 22 + 2, 126 - ((i * i * 11) % 30), 3, 2, foundry > 0))}
 <g fill="#213442">
 ${repeat(3, (i) => '<g transform="translate(' + (187 + i * 25) + " " + (52 - foundry * 10 + i * 6) + ')"><path d="M0 94L4 14h12l4 80Z"/><path stroke="#cb6b52" stroke-width="8" d="M4 22h12M4 38h12"/>' + (foundry === 4 ? '<circle cx="10" cy="9" r="6" fill="#f9ccb0"><animate attributeName="cy" values="9;-15" dur="' + (2 + i * 0.3) + 's" repeatCount="indefinite"/><animate attributeName="opacity" values=".6;0" dur="' + (2 + i * 0.3) + 's" repeatCount="indefinite"/></circle>' : "") + "</g>")}
 <path d="M140 141V96l36-17v17l36-17v17l36-17v17h34v45z"/>
 ${windows(151, 104, 17, 3, foundry === 4)}
 ${repeat(3, (i) => {
   let h = 38 + tower * (i === 1 ? 19 : 11),
     x = 441 + i * 32;
   return (
     span(x, h, 31, "#193445") +
     windows(x + 4, 144 - h, 4, Math.floor((h - 8) / 8), tower === 4) +
     '<path stroke="#193445" stroke-width="3" d="M' +
     (x + 15) +
     " " +
     (139 - h) +
     'v-12"/>'
   );
 })}
 ${tower === 4 ? '<circle cx="488" cy="13" r="3" fill="#ff8159"><animate attributeName="opacity" values="1;.2;1" dur="2s" repeatCount="indefinite"/></circle>' : ""}
 <g transform="translate(0 ${(4 - pier) * 11})"><path d="M337 137l18-71 11-5 19 76h-8l-17-61-16 61zM329 61h89v6h-89z"/><path fill="none" stroke="#213442" stroke-width="3" d="M330 61l30-16 57 16m-57-16v17m42 4v24"/>${pier === 4 ? '<path fill="#ffae51" d="M390 89h24v12h-24z"/>' : ""}</g>
 <path d="M0 135h560v43H0z"/>
 <path fill="#325562" d="M259 137h301v41H231z"/>
 ${repeat(24, (i) => '<path stroke="' + (i % 3 ? "#528083" : "#ffb875") + '" stroke-width="2" d="M' + (265 + ((i * 83) % 271)) + " " + (141 + ((i * 19) % 36)) + "h" + (6 + ((i * 3) % 19)) + '"/>')}
 ${pier === 4 ? '<g><animateTransform attributeName="transform" type="translate" values="0 0;0 2;0 0" dur="3s" repeatCount="indefinite"/><path d="M305 130h121l-16 15h-94Z"/><path fill="#e9d2ac" d="M317 130v-23h23v23z"/>' + repeat(3, (i) => '<rect fill="' + ["#ba6254", "#ffb94c", "#64aa99"][i] + '" x="' + (343 + 23 * i) + '" y="117" width="21" height="12"/>') + "</g>" : ""}
 ${repeat(2 + rail, (i) => '<path fill="#142933" d="M' + i * 47 + ' 105h9v56h-9zm-5-2h47v7h-47z"/>')}
 ${train}
 <path fill="#122734" d="M0 151h57l33-13 43 16 67-7 48 31H0z"/>
 </g></svg>`;
}
