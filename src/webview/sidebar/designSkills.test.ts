import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { hasControlChars } from '../frame/frameMessages';
import { DESIGN_SKILLS, creditLine, designSkillById, githubText } from './designSkills';

const filled = (value: string): boolean => value.trim() !== '';

test('every entry credits its skill in full (LT-11)', () => {
	assert.equal(DESIGN_SKILLS.length, 3);
	for (const skill of DESIGN_SKILLS) {
		for (const field of [skill.name, skill.summary, skill.license, skill.installCommand]) {
			assert.ok(filled(field), skill.id);
		}
		assert.ok(skill.creators.length > 0 && skill.creators.every(filled), `${skill.id} creators`);
		assert.ok(
			skill.maintainers.length > 0 && skill.maintainers.every(filled),
			`${skill.id} maintainers`,
		);
		assert.ok(skill.githubUrl.startsWith('https://github.com/'), skill.id);
		const strings = [
			skill.id,
			skill.name,
			skill.summary,
			skill.githubUrl,
			skill.license,
			skill.installCommand,
			...skill.creators,
			...skill.maintainers,
		];
		for (const value of strings) {
			assert.ok(!hasControlChars(value), `${skill.id}: ${value}`);
		}
	}
});

test('ids are unique and use the id charset', () => {
	const ids = DESIGN_SKILLS.map((skill) => skill.id);
	assert.equal(new Set(ids).size, ids.length);
	for (const id of ids) {
		assert.match(id, /^[a-z0-9-]{1,32}$/);
	}
});

test('designSkillById finds own entries only', () => {
	assert.equal(designSkillById('impeccable')?.name, 'Impeccable');
	assert.equal(designSkillById('__proto__'), undefined);
	assert.equal(designSkillById('toString'), undefined);
});

test('creditLine: one form when creators and maintainers match, two otherwise', () => {
	const impeccable = designSkillById('impeccable');
	assert.ok(impeccable !== undefined);
	assert.equal(creditLine(impeccable), 'Created and maintained by Paul Bakaus');
	assert.equal(
		creditLine({ ...impeccable, creators: ['A', 'B'], maintainers: ['C'] }),
		'Created by A, B; maintained by C',
	);
	assert.equal(githubText(impeccable), 'github.com/pbakaus/impeccable');
});
