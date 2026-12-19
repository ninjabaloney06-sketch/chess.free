// Opening book lookups (position hash + chess.com [ECOUrl] parsing).
(function (root) {
  'use strict';

  // FNV-1a hash of piece placement, side to move, and castling rights.
  function hash(fen) {
    const parts = fen.split(' ');
    const key = `${parts[0]} ${parts[1]} ${parts[2]}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  let book = null;
  function inBook(fen) {
    if (!book) book = new Set((root.OPENING_CODES || '').split(',').filter(Boolean).map((c) => parseInt(c, 36)));
    return book.has(hash(fen));
  }

  // Count how many plies of `sans` match chess.com's [ECOUrl] opening slug (0 on mismatch).
  function ecoUrlPlies(url, sans) {
    if (!url) return 0;
    const slug = decodeURIComponent(String(url).split('/').pop()).replace(/O-O-O/g, 'O_O_O').replace(/O-O/g, 'O_O');
    let ply = -1, last = -1;
    for (const tok of slug.split('-')) {
      const m = tok.match(/^(\d+)\.(\.\.)?(.+)$/);
      if (m) ply = (+m[1] - 1) * 2 + (m[2] ? 1 : 0);
      else if (ply >= 0) ply++;
      else continue;
      const san = (m ? m[3] : tok).replace(/_/g, '-');
      if (ply >= sans.length || sans[ply].replace(/[+#]/g, '') !== san.replace(/[+#]/g, '')) return 0;
      last = ply;
    }
    return last + 1;
  }

  const api = { hash, inBook, ecoUrlPlies };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpeningBook = api;
})(typeof window !== 'undefined' ? window : globalThis);
