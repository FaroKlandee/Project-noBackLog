/**
 * What deleting an account takes with it, for the confirmation dialogs:
 * " and your 3 boards, with every list and card on them".
 *
 * @param {number|null} count - How many boards, or null when unknown.
 * @param {'your'|'their'} whose
 * @returns {string} Goes straight after "account"; empty when there are no boards.
 */
export function boardsLost(count, whose) {
	if (count === 0) return '';
	if (count === null) return ` and all ${whose} boards, with every list and card on them`;
	if (count === 1) return ` and ${whose} 1 board, with every list and card on it`;
	return ` and ${whose} ${count} boards, with every list and card on them`;
}
