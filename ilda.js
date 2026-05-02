class IldaWriter {
  constructor() { this.frames = []; }
  addFrame(points) { this.frames.push(points); }
  clear() { this.frames = []; }

  generateBlob() {
    let totalBytes = 0;
    for (let frame of this.frames) { totalBytes += 32 + (frame.length * 10); }
    totalBytes += 32; // Header końcowy

    const buffer = new ArrayBuffer(totalBytes);
    const view = new DataView(buffer);
    let offset = 0;

    for (let i = 0; i < this.frames.length; i++) {
      let points = this.frames[i];
      // NAGŁÓWEK FORMATU 4
      view.setUint8(offset++, 73); view.setUint8(offset++, 76); // IL
      view.setUint8(offset++, 68); view.setUint8(offset++, 65); // DA
      offset += 3; view.setUint8(offset++, 4); // Format 4 (3D)
      const name = "P5JSANIM"; for(let c=0; c<8; c++) view.setUint8(offset++, name.charCodeAt(c) || 32);
      const company = "WEBILDA "; for(let c=0; c<8; c++) view.setUint8(offset++, company.charCodeAt(c) || 32);
      view.setUint16(offset, points.length, false); offset += 2;
      view.setUint16(offset, i, false); offset += 2;
      view.setUint16(offset, this.frames.length, false); offset += 2;
      view.setUint8(offset++, 0); offset += 1; // Scanner + Reserved

      for (let p of points) {
        view.setInt16(offset, Math.round(p.x * 32767), false); offset += 2;
        view.setInt16(offset, Math.round(p.y * 32767), false); offset += 2;
        view.setInt16(offset, 0, false); offset += 2; // Z=0
        view.setUint8(offset++, p.blank ? 64 : 0); // Status Byte
        view.setUint8(offset++, 255); view.setUint8(offset++, 255); view.setUint8(offset++, 255); // B, G, R
      }
    }
    // EOF
    view.setUint8(offset++, 73); view.setUint8(offset++, 76); view.setUint8(offset++, 68); view.setUint8(offset++, 65);
    offset += 3; view.setUint8(offset++, 4);
    for(let c=0; c<16; c++) view.setUint8(offset++, 32);
    view.setUint16(offset, 0, false);
    return new Blob([buffer], { type: "application/octet-stream" });
  }

  save(filename = "animacja_laserowa.ild") {
    if(this.frames.length === 0) return alert("Bufor jest pusty!");
    const blob = this.generateBlob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    this.clear();
  }
}