import { describe, expect, it } from 'vitest';
import { centipawnLoss, finalScore, gradeMove, moveAccuracy, movePoints, multiplier, streakBonus, winChance, winPct } from './scoring';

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

describe('human-style move grading', () => {
  it('computes centipawn loss from the mover POV', () => {
    expect(centipawnLoss(50, -60)).toBe(110);
    expect(centipawnLoss(50, 80)).toBe(0);
  });

  it('maps evaluations to winning chances', () => {
    expect(winChance(0)).toBe(0);
    expect(winChance(1000)).toBeGreaterThan(0.95);
    expect(winChance(-1000)).toBeLessThan(-0.95);
  });

  it('calls a dropped pawn in an equal position an inaccuracy, not a disaster', () => {
    expect(gradeMove(-20, -120)).toBe('inaccuracy');
  });

  it('does not punish a pawn when you are already winning big', () => {
    expect(gradeMove(600, 500)).toBe('good');
  });

  it('forgives a 1.2 pawn slip in a position that was already bad (the Bd2 case)', () => {
    expect(gradeMove(-150, -270)).toBe('inaccuracy');
  });

  it('grades bigger losses as mistakes and blunders', () => {
    expect(gradeMove(0, -150)).toBe('mistake');
    expect(gradeMove(0, -300)).toBe('blunder');
    expect(gradeMove(50, -30000)).toBe('blunder');
  });

  it('turns evaluations into winning percentages', () => {
    expect(winPct(0)).toBe(50);
    expect(winPct(300)).toBeGreaterThan(70);
    expect(winPct(-300)).toBeLessThan(30);
    expect(winPct(100) + winPct(-100)).toBeCloseTo(100);
  });

  it('scores move accuracy from the drop in winning chances', () => {
    expect(moveAccuracy(55, 55)).toBeCloseTo(100, 0);
    expect(moveAccuracy(55, 60)).toBeCloseTo(100, 0);
    expect(moveAccuracy(60, 50)).toBeGreaterThan(60);
    expect(moveAccuracy(60, 50)).toBeLessThan(70);
    expect(moveAccuracy(70, 20)).toBeLessThan(15);
    expect(moveAccuracy(90, 0)).toBe(0);
  });
});
