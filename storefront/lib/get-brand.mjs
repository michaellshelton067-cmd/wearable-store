import 'server-only';
import {cache} from 'react';
import {connection} from 'next/server';
import {readBrand} from './brand.mjs';

export const getBrand = cache(async () => {
  await connection();
  return readBrand(process.env);
});
