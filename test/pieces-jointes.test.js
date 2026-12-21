const assert = require('node:assert/strict');
const { describe, it, after } = require('node:test');

const vraiFetch = global.fetch;
const MO = 1024 * 1024;
global.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8 * MO) });
const { cacheAttachments, getCachedAttachments } = require('../utils/attachmentCache.js');

describe('mémoire des pièces jointes gardées pour les logs', () => {
	after(() => { global.fetch = vraiFetch; });

	it('ne dépasse pas 100 Mo : les plus anciennes laissent la place', async () => {
		const fichier = new Map([['a', { name: 'image.png', size: 8 * MO, url: 'https://cdn.test/a', contentType: 'image/png' }]]);
		for (let n = 1; n <= 20; n++) await cacheAttachments(String(n), fichier);
		const gardees = [];
		for (let n = 1; n <= 20; n++) if (getCachedAttachments(String(n))) gardees.push(n);
		assert.deepEqual(gardees, [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], '12 × 8 Mo = 96 Mo');
	});
});
