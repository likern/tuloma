```{=html}
<div class="dot-widget" id="dot-widget">
  <div class="dot-plots">
    <figure>
      <figcaption>Стрелки и проекция на ось <i>a</i></figcaption>
      <svg viewBox="0 0 320 203" role="img" aria-labelledby="dot-plane-title dot-plane-desc">
        <title id="dot-plane-title">Ортогональная проекция вектора b</title>
        <desc id="dot-plane-desc">При угле 60° проекция равна +2.</desc>
        <defs>
          <marker id="dot-tip-b" viewBox="0 0 10 8" refX="9" refY="4" markerWidth="10" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 10 4 0 8Z" fill="#2f5d8a"/></marker>
          <marker id="dot-tip-a" viewBox="0 0 10 8" refX="9" refY="4" markerWidth="10" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 10 4 0 8Z" fill="#22262b"/></marker>
        </defs>
        <path class="dot-grid" d="M56 143a104 104 0 0 1 208 0"/>
        <path class="dot-axis" d="M29 143h262 M56 143v5 M264 143v5"/>
        <text x="56" y="162" text-anchor="middle">−4</text><text x="264" y="162" text-anchor="middle">+4</text>
        <path class="dot-angle" id="dot-arc" d="M180 143A20 20 0 0 0 170 125.68"/>
        <path class="dot-drop" id="dot-drop" d="M212 52.93V143"/>
        <path class="dot-angle" id="dot-right" d="M205 143v-7h7"/>
        <line class="dot-vector-b" id="dot-b" x1="160" y1="143" x2="212" y2="52.93" marker-end="url(#dot-tip-b)"/>
        <line class="dot-vector-a" id="dot-a" x1="160" y1="143" x2="186" y2="143" marker-end="url(#dot-tip-a)"/>
        <circle cx="160" cy="143" r="3" fill="currentColor"/>
        <text x="151" y="162">O</text>
        <text id="dot-label-a" x="186" y="161" text-anchor="middle">a</text><text id="dot-label-b" x="219" y="47">b</text>
        <path id="dot-bracket" class="dot-span" d="M160 180H212 M160 175v10 M212 175v10"/>
      </svg>
    </figure>
    <figure>
      <figcaption>Произведение при повороте</figcaption>
      <svg viewBox="0 0 320 203" role="img" aria-labelledby="dot-graph-title dot-graph-desc">
        <title id="dot-graph-title">График a · b от угла между векторами</title>
        <desc id="dot-graph-desc">При угле 60° скалярное произведение равно +2.</desc>
        <text x="40" y="20">a · b</text>
        <path class="dot-grid" d="M40 33h260 M40 65h260 M40 129h260 M40 161h260 M170 33v128"/>
        <path class="dot-axis" d="M40 33v128h260 M40 97h260"/>
        <g text-anchor="end"><text x="33" y="38">8</text><text x="33" y="70">4</text><text x="33" y="102">0</text><text x="33" y="134">−4</text><text x="33" y="166">−8</text></g>
        <g text-anchor="middle"><text x="40" y="181">0°</text><text x="170" y="181">90°</text><text x="300" y="181">180°</text><text x="170" y="200">Угол между a и b</text></g>
        <polyline class="dot-vector-b" id="dot-curve" points="40.00,65.00 47.22,65.12 54.44,65.49 61.67,66.09 68.89,66.93 76.11,68.00 83.33,69.29 90.56,70.79 97.78,72.49 105.00,74.37 112.22,76.43 119.44,78.65 126.67,81.00 133.89,83.48 141.11,86.06 148.33,88.72 155.56,91.44 162.78,94.21 170.00,97.00 177.22,99.79 184.44,102.56 191.67,105.28 198.89,107.94 206.11,110.52 213.33,113.00 220.56,115.35 227.78,117.57 235.00,119.63 242.22,121.51 249.44,123.21 256.67,124.71 263.89,126.00 271.11,127.07 278.33,127.91 285.56,128.51 292.78,128.88 300.00,129.00"/>
        <path id="dot-sample" class="dot-drop" d="M126.67 81V161"/>
        <circle id="dot-value" cx="126.67" cy="81" r="4.5" fill="#2f5d8a"/>
      </svg>
    </figure>
  </div>
  <div class="dot-controls">
    <label for="dot-theta">Угол между стрелками <output id="dot-degrees" for="dot-theta">60°</output>
      <input id="dot-theta" type="range" min="0" max="180" value="60" step="1" disabled></label>
    <label for="dot-size">Длина вектора <i>a</i> <output id="dot-length" for="dot-size">1</output>
      <input id="dot-size" type="range" min="1" max="2" value="1" step="0.25" disabled></label>
  </div>
  <p class="dot-result" id="dot-result" role="status">Скалярная проекция +2. Скалярное произведение +2.</p>
</div>
```
