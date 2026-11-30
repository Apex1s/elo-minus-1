import { describe, expect, it } from 'vitest';
import { centipawnLoss, finalScore, isBlunder, movePoints, multiplier, streakBonus } from './scoring';

describe('combo multiplier', () => {
  it('starts at x1 and steps up every 3 correct moves', () => {
    expect(multiplier(0)).toBe(1);
    expect(multiplier(1)).toBe(1);
    expect(multiplier(2)).toBe(1);
    expect(multiplier(3)).toBe(1.5);
    expect(multiplier(5)).toBe(1.5);
    expect(multiplier(6)).toBe(2);
    expect(multiplier(9)).toBe(2.5);
  });

  it('caps at x4', () => {
    expect(multiplier(18)).toBe(4);
    expect(multiplier(100)).toBe(4);
  });

  it('scales move points', () => {
    expect(movePoints(1)).toBe(10);
    expect(movePoints(3)).toBe(15);
    expect(movePoints(6)).toBe(20);
  });
});

describe('final score', () => {
  it('adds depth and streak bonuses', () => {
    expect(streakBonus(4)).toBe(16);
    expect(finalScore(100, 12, 4)).toBe(100 + 60 + 16);
    expect(finalScore(0, 0, 0)).toBe(0);
  });

  it('a perfect 12-move run beats a broken one', () => {
    let perfect = 0;
    for (let s = 1; s <= 12; s++) perfect += movePoints(s);
    let broken = 0;
    for (let s = 1; s <= 6; s++) broken += movePoints(s);
    for (let s = 1; s <= 5; s++) broken += movePoints(s);
    expect(finalScore(perfect, 12, 12)).toBeGreaterThan(finalScore(broken, 12, 6));
  });
});

describe('engine verdict', () => {
  it('computes centipawn loss from the mover POV', () => {
    expect(centipawnLoss(50, -60)).toBe(110);
    expect(centipawnLoss(50, 80)).toBe(0);
  });

  it('flags a blunder at >= 1 pawn', () => {
    expect(isBlunder(30, -70)).toBe(true);
    expect(isBlunder(30, -69)).toBe(false);
  });
});
