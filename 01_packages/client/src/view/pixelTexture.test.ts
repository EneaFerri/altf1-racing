import { describe, expect, it } from 'vitest';
import { TEAMS } from '@altf1/shared';
import { PLAYER_LIVERIES, playerLivery, TEAM_LIVERIES } from './pixelTexture';

describe('playerLivery', () => {
  it('gives every one of the 8 players its own colour, then wraps around', () => {
    expect(new Set(PLAYER_LIVERIES.map((l) => l.body)).size).toBe(8);
    expect(playerLivery(0)).toBe(PLAYER_LIVERIES[0]);
    expect(playerLivery(7)).toBe(PLAYER_LIVERIES[7]);
    expect(playerLivery(8)).toBe(PLAYER_LIVERIES[0]);
    expect(playerLivery(-1)).toBe(PLAYER_LIVERIES[7]);
  });
});

describe('team liveries', () => {
  it('has one per team, each with its own colours', () => {
    expect(Object.keys(TEAM_LIVERIES).sort()).toEqual(TEAMS.map((t) => t.id).sort());
    const bodies = TEAMS.map((t) => TEAM_LIVERIES[t.id].body);
    expect(new Set(bodies).size).toBe(TEAMS.length);
  });
});
