// ミニマップ (北 = -z が上)
export function createMinimap(el, mapImage, extent, landmarks) {
  const css = el.clientWidth || 150, dpr = Math.min(devicePixelRatio || 1, 2);
  el.width = css * dpr; el.height = css * dpr;
  const g = el.getContext('2d'), S = el.width;
  const toPx = (x, z) => [(x + extent) / (2 * extent) * S, (z + extent) / (2 * extent) * S];
  let frame = 0;
  return function draw(player) {
    if (frame++ % 3) return;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2); g.clip();
    g.drawImage(mapImage, 0, 0, S, S);
    g.font = `bold ${11 * dpr}px sans-serif`;
    g.textAlign = 'center';
    for (const l of landmarks) {
      const [px, py] = toPx(l.x, l.z);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.beginPath(); g.arc(px, py, 3 * dpr, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff';
      g.fillText(l.name, px, py - 6 * dpr);
    }
    const [px, py] = toPx(player.x, player.z);
    g.translate(px, py);
    g.rotate(-player.yaw);
    g.fillStyle = '#ffdd44'; g.strokeStyle = '#000'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.moveTo(0, -8 * dpr); g.lineTo(5 * dpr, 6 * dpr); g.lineTo(0, 3 * dpr); g.lineTo(-5 * dpr, 6 * dpr); g.closePath();
    g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff'; g.font = `bold ${10 * dpr}px sans-serif`; g.fillText('N', S / 2, 12 * dpr);
  };
}
