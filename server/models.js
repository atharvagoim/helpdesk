import mongoose from 'mongoose';
import { STATUSES, PRIORITIES, CATEGORIES, ROLES } from './lib/constants.js';

const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });

const userSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'customer' },
  },
  { timestamps: true }
);

// History is embedded so a change and its audit entry are written atomically.
const eventSchema = new Schema(
  {
    type: { type: String, required: true },
    actorName: String,
    actorRole: String,
    detail: String,
    internal: { type: Boolean, default: false }, // never sent to customers
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Set while a ticket waits for an admin to review it.
const flagSchema = new Schema(
  { reason: String, deleteAt: { type: Date, required: true } },
  { _id: false }
);

// Set while an admin is replying, so the agent cannot answer at the same time.
const lockSchema = new Schema(
  { by: { ...ref('User'), required: true }, name: String, until: { type: Date, required: true } },
  { _id: false }
);

const ticketSchema = new Schema(
  {
    number: { type: Number, unique: true },
    customer: { ...ref('User'), required: true },
    assignee: { ...ref('User'), default: null },
    subject: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, enum: CATEGORIES, required: true },
    priority: { type: String, enum: PRIORITIES, required: true },
    status: { type: String, enum: STATUSES, default: 'Open', index: true },
    flag: { type: flagSchema, default: null },
    lock: { type: lockSchema, default: null },
    history: [eventSchema],
    // Separate from updatedAt so internal activity is invisible to customers.
    lastPublicActivityAt: { type: Date, default: Date.now },
    version: { type: Number, default: 0 }, // optimistic concurrency
  },
  { timestamps: true }
);

// One for each list: all tickets, one assignee's, one customer's.
ticketSchema.index({ updatedAt: -1 });
ticketSchema.index({ assignee: 1, updatedAt: -1 });
ticketSchema.index({ customer: 1, lastPublicActivityAt: -1 });

// MongoDB itself deletes a flagged ticket once deleteAt passes. Tickets without a flag never expire.
// Flagged tickets cannot receive messages, so nothing is left behind.
ticketSchema.index({ 'flag.deleteAt': 1 }, { expireAfterSeconds: 0 });

const messageSchema = new Schema(
  {
    ticket: { ...ref('Ticket'), required: true },
    author: { ...ref('User'), required: true },
    body: { type: String, required: true },
    internal: { type: Boolean, default: false },
  },
  { timestamps: true }
);

messageSchema.index({ ticket: 1, createdAt: 1 });

const notificationSchema = new Schema({
  user: { ...ref('User'), required: true },
  ticket: { ...ref('Ticket'), required: true },
  type: { type: String, required: true },
  text: { type: String, required: true },
  read: { type: Boolean, default: false },
  at: { type: Date, required: true },
});
notificationSchema.index({ user: 1, at: -1 });
notificationSchema.index({ at: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 }); // removed after 30 days

const counterSchema = new Schema({ _id: String, value: Number });

export const User = model('User', userSchema);
export const Ticket = model('Ticket', ticketSchema);
export const Message = model('Message', messageSchema);
export const Notification = model('Notification', notificationSchema);
export const Counter = model('Counter', counterSchema);

export async function nextTicketNumber() {
  const counter = await Counter.findOneAndUpdate(
    { _id: 'ticket' },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return 1000 + counter.value;
}
