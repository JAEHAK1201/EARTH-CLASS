/* 오래된 브라우저(예: iPadOS 15 이하 사파리)를 위한 보충 코드.
   둥근 모서리 사각형(roundRect)이 없으면 직접 그려 줍니다. */
(function () {
  const P = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  if (P && !P.roundRect) {
    P.roundRect = function (x, y, w, h, r) {
      let rr = Array.isArray(r) ? (r[0] || 0) : (r || 0);
      if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
      rr = Math.max(0, Math.min(rr, w / 2, h / 2));
      this.moveTo(x + rr, y);
      this.arcTo(x + w, y, x + w, y + h, rr);
      this.arcTo(x + w, y + h, x, y + h, rr);
      this.arcTo(x, y + h, x, y, rr);
      this.arcTo(x, y, x + w, y, rr);
      this.closePath();
    };
  }
})();
