import { describe, expect, it } from 'vitest';
import { boardsLost } from './boardsLost';

describe('boardsLost', () => {
	it.each([
		[0, ''],
		[1, ' and your 1 board, with every list and card on it'],
		[2, ' and your 2 boards, with every list and card on them'],
		[null, ' and all your boards, with every list and card on them'],
	])('describes %s boards', (count, expected) => {
		expect(boardsLost(count, 'your')).toBe(expected);
	});
});
