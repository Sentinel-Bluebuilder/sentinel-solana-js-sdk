import { Client, type ClientOptions } from '../program/client.js';
import { newAdmin, type Admin } from './admin.js';
import { newOperator, type Operator } from './operator.js';
import { newUser, type User } from './user.js';

/** Everything the program can do, by who does it. */
export interface Sentinel {
  readonly admin: Admin;
  readonly operator: Operator;
  readonly read: Client;
  readonly user: User;
}

/** All parts at once. An app that needs one part takes `newUser`, `newOperator` or `newAdmin` and stays smaller. */
export function newSentinel(options: ClientOptions): Sentinel {
  const read = new Client(options);
  return { admin: newAdmin(read), operator: newOperator(read), read, user: newUser(read) };
}
