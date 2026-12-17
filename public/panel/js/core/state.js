"use strict";
const assistantHistory=[];
const $ = (id) => document.getElementById(id);
let config = {},
  secrets = new Set(),
  csrf = "",
  revision = "",
  current = "overview",
  setupRequired = false,
  sequence = 0,
  dirty = false,
  autoSaveTimer,
  testTimer,
  editGeneration = 0,
  saveInFlight = false,
  pendingSave = null;
const invalidJSON = new Set();
