import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const parameters = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const dummySalt = randomBytes(16);
const hashPrefix = "$argon2id$v=19$m=19456,t=2,p=1$";

export async function pinHash(pin, salt = randomBytes(16)) {
  const tag = await derive("argon2id", { ...parameters, message: pin, nonce: salt });
  return `${hashPrefix}${salt.toString("base64").slice(0, -2)}$${tag.toString("base64").slice(0, -1)}`;
}

export async function dummyPinHash(pin) {
  await pinHash(pin, dummySalt);
}

export async function verifyPin(pin, encoded) {
  const match = typeof encoded === "string" && encoded.startsWith(hashPrefix) &&
    /^([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/.exec(encoded.slice(hashPrefix.length));
  if (!match) {
    await dummyPinHash(pin);
    return false;
  }

  const salt = Buffer.from(match[1], "base64");
  const tag = await derive("argon2id", { ...parameters, message: pin, nonce: salt });
  return timingSafeEqual(tag, Buffer.from(match[2], "base64"));
}
