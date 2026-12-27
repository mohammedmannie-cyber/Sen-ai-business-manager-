"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import "./mobile.css";

const ROBOT = "https://media.easy-peasy.ai/8d7177bc-dc15-4f04-ac4d-cb7e09b72cd9/ff3cefb4-59e3-4e3c-91d7-3ae90422ca63_medium.webp";

function cleanSourceUrl(value: unknown): string { const raw=String(value??"").trim(); const marker=raw.indexOf("]("); const candidate=marker>=0&&raw.endsWith(")")?raw.slice(marker+2,-1).replace(/\\([\\&()])/g,"$1"):raw; try { const url=new URL(candidate); return url.protocol==="https:"||url.protocol==="http:"?url.toString():""; } catch { return ""; } }
function firstBusinessImage(value: unknown): string { return Array.isArray(value)?cleanSourceUrl(value[0]):""; }
