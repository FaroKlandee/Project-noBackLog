/**
 * @fileoverview useAuth outside an AuthProvider fails loudly, rather than
 * handing components a null they'd crash on later.
 */

import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAuth } from './useAuth';

describe('useAuth', () => {
	it('throws outside an AuthProvider', () => {
		/* React logs the render error itself; keep the test output clean. */
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

		expect(() => renderHook(() => useAuth())).toThrow(
			'useAuth must be used inside an AuthProvider.'
		);

		consoleError.mockRestore();
	});
});
