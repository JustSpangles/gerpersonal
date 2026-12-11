import { MAX_PHOTO_BYTES } from '@ger/shared';
import { describe, expect, it } from 'vitest';
import { MEDIA_ACCEPT, photoProblem } from './photos.ts';

describe('antes de subir una foto', () => {
  it('JPG, PNG y WebP de hasta 15 MB pasan', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(photoProblem({ type, size: 1000 })).toBeNull();
    expect(photoProblem({ type: 'image/jpeg', size: MAX_PHOTO_BYTES })).toBeNull();
  });

  it('otros tipos (HEIC del iPhone, GIF, PDF) no, y lo dice', () => {
    for (const type of ['image/heic', 'image/gif', 'application/pdf', '']) {
      expect(photoProblem({ type, size: 1000 })).toBe('Tiene que ser una foto JPG, PNG o WebP.');
    }
  });

  it('más de 15 MB no', () => {
    expect(photoProblem({ type: 'image/jpeg', size: MAX_PHOTO_BYTES + 1 })).toBe('La foto pasa de 15 MB.');
  });
});

describe('el selector de archivos de un registro', () => {
  it('ofrece fotos y videos MP4', () => {
    expect(MEDIA_ACCEPT.split(',')).toEqual(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']);
  });
});
