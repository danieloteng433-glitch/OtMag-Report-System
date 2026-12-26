import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');
const OUT_DIR = path.join(ROOT, 'public', 'desktop-setup');

fs.mkdirSync(OUT_DIR, { recursive: true });

function replaceExact(source, search, replacement, label) {
  const idx = source.indexOf(search);
  if (idx === -1) {
    throw new Error(`Patch failed (${label}): target snippet not found`);
  }
  const second = source.indexOf(search, idx + search.length);
  if (second !== -1) {
    throw new Error(`Patch failed (${label}): target snippet matched multiple times`);
  }
  return source.slice(0, idx) + replacement + source.slice(idx + search.length);
}

function toCRLF(text) {
  return text.replace(/\r?\n/g, '\r\n');
}

function validateHtmlScripts(html, label) {
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let count = 0;
  while ((match = scriptRegex.exec(html)) !== null) {
    const tagOpen = match[0].slice(0, match[0].indexOf('>') + 1);
    if (/\bsrc\s*=/i.test(tagOpen)) continue;
    const body = match[1].trim();
    if (!body) continue;
    if (/type\s*=\s*["']application\/(ld\+)?json["']/i.test(tagOpen)) {
      JSON.parse(body);
    } else {
      new vm.Script(body, { filename: `${label}#script-${count + 1}.js` });
    }
    count++;
  }
  return count;
}

const patchLog = [];

// 1. Patch Untitled-3_0840b27d.html -> Class Report Card Studio.html
{
  const srcPath = path.join(SRC_DIR, 'Untitled-3_0840b27d.html');
  let html = fs.readFileSync(srcPath, 'utf8');

  // Fix 1: Include groupWork in CLASS_SCORE_ASSESSMENTS (150 raw max)
  html = replaceExact(
    html,
    `\tCLASS_SCORE_ASSESSMENTS = [\n\t\t"cat1",\n\t\t"cat2",\n\t\t"projectWork"\n\t];`,
    `\tCLASS_SCORE_ASSESSMENTS = [\n\t\t"cat1",\n\t\t"cat2",\n\t\t"groupWork",\n\t\t"projectWork"\n\t];`,
    'grading.ts CLASS_SCORE_ASSESSMENTS groupWork'
  );
  patchLog.push('CLASS_SCORE_ASSESSMENTS now includes groupWork (raw max 150).');

  // Fix 2: Align reportSubjectScore & reportScoreSummary rounding with reportMarkup
  html = replaceExact(
    html,
    `function reportSubjectScore(student, subject, mockOnly = false) {\n\tif (mockOnly) return assessmentScore(student, subject, ["examination"]);\n\tconst classScore = weightedAssessmentScore(student, subject, CLASS_SCORE_ASSESSMENTS, 50);\n\tconst examScore = weightedAssessmentScore(student, subject, ["examination"], 50);\n\tif (!classScore && !examScore) return null;\n\treturn {\n\t\tscore: (classScore?.score || 0) + (examScore?.score || 0),\n\t\tmaximum: (classScore?.maximum || 0) + (examScore?.maximum || 0)\n\t};\n}`,
    `function reportSubjectScore(student, subject, mockOnly = false) {\n\tif (mockOnly) return assessmentScore(student, subject, ["examination"]);\n\tconst classScore = weightedAssessmentScore(student, subject, CLASS_SCORE_ASSESSMENTS, 50);\n\tconst examScore = weightedAssessmentScore(student, subject, ["examination"], 50);\n\tif (!classScore && !examScore) return null;\n\treturn {\n\t\tscore: (classScore ? Math.round(classScore.score) : 0) + (examScore ? Math.round(examScore.score) : 0),\n\t\tmaximum: (classScore?.maximum || 0) + (examScore?.maximum || 0)\n\t};\n}`,
    'grading.ts reportSubjectScore rounding'
  );
  html = replaceExact(
    html,
    `\t\tif (classScore) {\n\t\t\tsummary.classScore += classScore.score;\n\t\t\tsummary.classMaximum += classScore.maximum;\n\t\t}\n\t\tif (examScore) {\n\t\t\tsummary.examsScore += examScore.score;\n\t\t\tsummary.examsMaximum += examScore.maximum;\n\t\t}\n\t\tif (classScore || examScore) {\n\t\t\tsummary.totalScore += (classScore?.score || 0) + (examScore?.score || 0);\n\t\t\tsummary.maximumScore += (classScore?.maximum || 0) + (examScore?.maximum || 0);\n\t\t}`,
    `\t\tconst classMark = classScore ? Math.round(classScore.score) : 0;\n\t\tconst examMark = examScore ? Math.round(examScore.score) : 0;\n\t\tif (classScore) {\n\t\t\tsummary.classScore += classMark;\n\t\t\tsummary.classMaximum += classScore.maximum;\n\t\t}\n\t\tif (examScore) {\n\t\t\tsummary.examsScore += examMark;\n\t\t\tsummary.examsMaximum += examScore.maximum;\n\t\t}\n\t\tif (classScore || examScore) {\n\t\t\tsummary.totalScore += classMark + examMark;\n\t\t\tsummary.maximumScore += (classScore?.maximum || 0) + (examScore?.maximum || 0);\n\t\t}`,
    'grading.ts reportScoreSummary rounding'
  );
  patchLog.push('reportSubjectScore and reportScoreSummary now round per subject to match printed report cards.');

  // Fix 3: Epsilon floating-point tie-breaking in classPositions & subjectPositions
  html = replaceExact(
    html,
    `\t})).filter((item) => item.summary.maximumScore > 0).sort((left, right) => right.summary.totalScore * left.summary.maximumScore - left.summary.totalScore * right.summary.maximumScore);\n\tconst positions = /* @__PURE__ */ new Map();\n\tlet previousSummary = null;\n\tlet currentPosition = 0;\n\trankedStudents.forEach((item, index) => {\n\t\tif (!previousSummary || item.summary.totalScore * previousSummary.maximumScore !== previousSummary.totalScore * item.summary.maximumScore) currentPosition = index + 1;`,
    `\t})).filter((item) => item.summary.maximumScore > 0).sort((left, right) => {\n\t\tconst diff = right.summary.totalScore * left.summary.maximumScore - left.summary.totalScore * right.summary.maximumScore;\n\t\treturn Math.abs(diff) <= 1e-6 ? 0 : diff;\n\t});\n\tconst positions = /* @__PURE__ */ new Map();\n\tlet previousSummary = null;\n\tlet currentPosition = 0;\n\trankedStudents.forEach((item, index) => {\n\t\tif (!previousSummary || Math.abs(item.summary.totalScore * previousSummary.maximumScore - previousSummary.totalScore * item.summary.maximumScore) > 1e-6) currentPosition = index + 1;`,
    'grading.ts classPositions epsilon tie-break'
  );
  html = replaceExact(
    html,
    `\t\t})).filter((item) => item.result !== null).sort((left, right) => right.result.score * left.result.maximum - left.result.score * right.result.maximum);\n\t\tconst positions = /* @__PURE__ */ new Map();\n\t\tlet previousResult = null;\n\t\tlet currentPosition = 0;\n\t\trankedStudents.forEach((item, index) => {\n\t\t\tif (!previousResult || item.result.score * previousResult.maximum !== previousResult.score * item.result.maximum) currentPosition = index + 1;`,
    `\t\t})).filter((item) => item.result !== null).sort((left, right) => {\n\t\t\tconst diff = right.result.score * left.result.maximum - left.result.score * right.result.maximum;\n\t\t\treturn Math.abs(diff) <= 1e-6 ? 0 : diff;\n\t\t});\n\t\tconst positions = /* @__PURE__ */ new Map();\n\t\tlet previousResult = null;\n\t\tlet currentPosition = 0;\n\t\trankedStudents.forEach((item, index) => {\n\t\t\tif (!previousResult || Math.abs(item.result.score * previousResult.maximum - previousResult.score * item.result.maximum) > 1e-6) currentPosition = index + 1;`,
    'grading.ts subjectPositions epsilon tie-break'
  );
  patchLog.push('classPositions and subjectPositions use epsilon (1e-6) tie-breaking.');

  // Fix 4: Parse JSON-array classTermRosters keys in buildLocalExamPerformanceReports
  html = replaceExact(
    html,
    `\t\tconst parts = key.split("::");\n\t\tconst className = parts[0]?.trim() || appState.settings.className || "";\n\t\tconst term = parts[1]?.trim() || appState.settings.term || "First Term";\n\t\tconst mode = parts[2] === "mock" ? "mock" : "exams";`,
    `\t\tlet parts = [];\n\t\tif (key.startsWith("[")) {\n\t\t\ttry {\n\t\t\t\tconst parsedKey = JSON.parse(key);\n\t\t\t\tif (Array.isArray(parsedKey)) parts = parsedKey.map((v) => String(v ?? ""));\n\t\t\t} catch {\n\t\t\t\tparts = key.split("::");\n\t\t\t}\n\t\t} else {\n\t\t\tparts = key.split("::");\n\t\t}\n\t\tconst className = parts[0]?.trim() || appState.settings.className || "";\n\t\tconst term = parts[1]?.trim() || appState.settings.term || "First Term";\n\t\tconst mode = parts[2] === "mock" ? "mock" : "exams";`,
    'performanceMetrics.ts parse JSON roster keys'
  );
  patchLog.push('buildLocalExamPerformanceReports parses JSON-encoded classTermRosters keys with :: legacy fallback.');

  // Fix 5: Preserve attendance.absent & attendance.late in storage.ts and runtime.ts
  html = replaceExact(
    html,
    `\t\t\tattendance: s.attendance && typeof s.attendance === "object" ? { present: String(s.attendance.present ?? "") } : { present: "" },`,
    `\t\t\tattendance: s.attendance && typeof s.attendance === "object" ? {\n\t\t\t\tpresent: String(s.attendance.present ?? ""),\n\t\t\t\t...(s.attendance.absent != null && String(s.attendance.absent) !== "" ? { absent: String(s.attendance.absent) } : {}),\n\t\t\t\t...(s.attendance.late != null && String(s.attendance.late) !== "" ? { late: String(s.attendance.late) } : {})\n\t\t\t} : { present: "" },`,
    'storage.ts preserve attendance absent/late'
  );
  html = replaceExact(
    html,
    `\t\t\tattendance: item.attendance && typeof item.attendance === "object" ? { present: String(item.attendance.present ?? "") } : { present: "" },\n\t\t\tinterest: typeof item.interest === "string" ? item.interest : ""\n\t\t}));`,
    `\t\t\tattendance: item.attendance && typeof item.attendance === "object" ? {\n\t\t\t\tpresent: String(item.attendance.present ?? ""),\n\t\t\t\t...(item.attendance.absent != null && String(item.attendance.absent) !== "" ? { absent: String(item.attendance.absent) } : {}),\n\t\t\t\t...(item.attendance.late != null && String(item.attendance.late) !== "" ? { late: String(item.attendance.late) } : {})\n\t\t\t} : { present: "" },\n\t\t\tinterest: typeof item.interest === "string" ? item.interest : ""\n\t\t}));`,
    'runtime.ts vault students preserve attendance absent/late'
  );
  html = replaceExact(
    html,
    `\t\t\tattendance: item.attendance && typeof item.attendance === "object" ? { present: String(item.attendance.present ?? "") } : { present: "" },\n\t\t\tinterest: typeof item.interest === "string" ? item.interest : ""\n\t\t};`,
    `\t\t\tattendance: item.attendance && typeof item.attendance === "object" ? {\n\t\t\t\tpresent: String(item.attendance.present ?? ""),\n\t\t\t\t...(item.attendance.absent != null && String(item.attendance.absent) !== "" ? { absent: String(item.attendance.absent) } : {}),\n\t\t\t\t...(item.attendance.late != null && String(item.attendance.late) !== "" ? { late: String(item.attendance.late) } : {})\n\t\t\t} : { present: "" },\n\t\t\tinterest: typeof item.interest === "string" ? item.interest : ""\n\t\t};`,
    'runtime.ts deletedArchive preserve attendance absent/late'
  );
  patchLog.push('attendance.absent and attendance.late are now preserved during storage load/save and vault recovery.');

  // Fix 6: Fix stale closure in Step3EnterScores voice entry using refs
  html = replaceExact(
    html,
    `\tconst activeStudentId = students.some((s) => s.id === selectedStudentId) ? selectedStudentId : students[0]?.id || "";\n\tconst activeStudent = students.find((s) => s.id === activeStudentId) || null;`,
    `\tconst activeStudentId = students.some((s) => s.id === selectedStudentId) ? selectedStudentId : students[0]?.id || "";\n\tconst activeStudent = students.find((s) => s.id === activeStudentId) || null;\n\tconst activeStudentIdRef = (0, import_react.useRef)(activeStudentId);\n\tactiveStudentIdRef.current = activeStudentId;\n\tconst handleScoreInputRef = (0, import_react.useRef)(null);`,
    'Step3EnterScores voice refs init'
  );
  html = replaceExact(
    html,
    `\t\telse if (score !== null && !requiredDigits) autoAdvanceTimerRef.current = window.setTimeout(() => {\n\t\t\tautoAdvanceTimerRef.current = null;\n\t\t\tif (activeFieldKeyRef.current === fieldKey) focusNextField(fieldKey, studentId);\n\t\t}, 800);\n\t};`,
    `\t\telse if (score !== null && !requiredDigits) autoAdvanceTimerRef.current = window.setTimeout(() => {\n\t\t\tautoAdvanceTimerRef.current = null;\n\t\t\tif (activeFieldKeyRef.current === fieldKey) focusNextField(fieldKey, studentId);\n\t\t}, 800);\n\t};\n\thandleScoreInputRef.current = handleScoreInput;`,
    'Step3EnterScores assign handleScoreInputRef'
  );
  html = replaceExact(
    html,
    `\t\t\t\tconst fieldKey = activeFieldKeyRef.current || fieldKeys[0];\n\t\t\t\tif (!fieldKey || !activeStudent) return;\n\t\t\t\tconst [subject, assessment] = fieldKey.split("::");`,
    `\t\t\t\tconst fieldKey = activeFieldKeyRef.current || fieldKeys[0];\n\t\t\t\tconst currentStudentId = activeStudentIdRef.current;\n\t\t\t\tif (!fieldKey || !currentStudentId) return;\n\t\t\t\tconst [subject, assessment] = fieldKey.split("::");`,
    'Step3EnterScores voice onresult read activeStudentIdRef'
  );
  html = replaceExact(
    html,
    `\t\t\t\tconst padded = String(recognized.score).padStart(isThree ? 3 : isTwo ? 2 : 1, "0");\n\t\t\t\thandleScoreInput(activeStudent.id, subject, assessment, padded);`,
    `\t\t\t\tconst padded = String(recognized.score).padStart(isThree ? 3 : isTwo ? 2 : 1, "0");\n\t\t\t\tif (handleScoreInputRef.current) handleScoreInputRef.current(currentStudentId, subject, assessment, padded);`,
    'Step3EnterScores voice onresult call handleScoreInputRef'
  );
  patchLog.push('Voice entry reads activeStudentIdRef and handleScoreInputRef so auto-advance targets the next student.');

  // Fix 7: Deduplicate updatedWithScores in addImportedRecords
  html = replaceExact(
    html,
    `\t\t\t\tif (!updatedStudentKeys.has(key)) {\n\t\t\t\t\tupdatedStudentKeys.add(key);\n\t\t\t\t\tupdatedCount++;\n\t\t\t\t}\n\t\t\t\tif (merged.filledCount > 0) updatedWithScores++;`,
    `\t\t\t\tif (!updatedStudentKeys.has(key)) {\n\t\t\t\t\tupdatedStudentKeys.add(key);\n\t\t\t\t\tupdatedCount++;\n\t\t\t\t\tif (merged.filledCount > 0) updatedWithScores++;\n\t\t\t\t}`,
    'App.tsx deduplicate updatedWithScores'
  );
  patchLog.push('addImportedRecords no longer double-counts updatedWithScores on duplicate import rows.');

  // Fix 8: Stop forcing schoolEmail to uppercase
  html = replaceExact(
    html,
    `\t\t\t\t\t\t\t\t\tid: "schoolEmail",\n\t\t\t\t\t\t\t\t\ttype: "email",\n\t\t\t\t\t\t\t\t\tvalue: settings.schoolEmail,\n\t\t\t\t\t\t\t\t\tonChange: (e) => handleUppercaseChange("schoolEmail", e),`,
    `\t\t\t\t\t\t\t\t\tid: "schoolEmail",\n\t\t\t\t\t\t\t\t\ttype: "email",\n\t\t\t\t\t\t\t\t\tvalue: settings.schoolEmail,\n\t\t\t\t\t\t\t\t\tonChange: (e) => onUpdateSetting("schoolEmail", e.target.value.trim()),`,
    'Step1ClassAndStudents schoolEmail casing'
  );
  patchLog.push('schoolEmail preserves standard email casing instead of forcing UPPERCASE.');

  // Fix 9: Allow zero scores (00) for CAT1/CAT2/GroupWork as well as Exam/ProjectWork
  html = replaceExact(
    html,
    `\t\tconst minimumScore = isThree ? 0 : isTwo ? 1 : 10;\n\t\tconst label = getAssessmentLabel(assessment);`,
    `\t\tconst minimumScore = 0;\n\t\tconst label = getAssessmentLabel(assessment);`,
    'Step3EnterScores allow zero score input'
  );
  html = replaceExact(
    html,
    `\t\t\t\tconst minScore = isThree ? 0 : isTwo ? 1 : 10;\n\t\t\t\tconst recognized = Array.from`,
    `\t\t\t\tconst minScore = 0;\n\t\t\t\tconst recognized = Array.from`,
    'Step3EnterScores allow zero score voice'
  );
  html = replaceExact(
    html,
    `text: \`\${label} scores must be \${requiredDigits ? \`\${requiredDigits} digits from \${String(minimumScore).padStart(requiredDigits, "0")}\` : "a whole number from 10"} to \${maximum}.\`,`,
    `text: \`\${label} scores must be \${requiredDigits ? \`\${requiredDigits} digits from \${String(minimumScore).padStart(requiredDigits, "0")}\` : "a whole number from 0"} to \${maximum}.\`,`,
    'Step3EnterScores zero score error text'
  );
  patchLog.push('Step3EnterScores now accepts 00 scores for CAT1, CAT2, and Group Work (both keyboard and voice).');

  // Fix 10: Reference active window.location.origin instead of hardcoded port 45821 in popup-blocked messages
  html = replaceExact(
    html,
    `\tif (!popup) throw new Error("Pop-up was blocked by the desktop window. Run the updated Install-StudentReportCard.bat installer (or press Ctrl+N, open Settings > Pop-ups and redirects, and allow http://localhost:45821), then click Cloud Sync again.");`,
    `\tif (!popup) throw new Error(\`Pop-up was blocked by the desktop window. Run the updated Install-StudentReportCard.bat installer (or press Ctrl+N, open Settings > Pop-ups and redirects, and allow \${typeof window !== "undefined" && window.location.origin && window.location.origin !== "null" ? window.location.origin : "http://localhost:45821-45860"}), then click Cloud Sync again.\`);`,
    'firebase.ts popup error origin 1'
  );
  html = replaceExact(
    html,
    `\tif (code === "auth/popup-blocked" || /popup-blocked/i.test(rawMsg)) {\n\t\treturn new Error("Pop-up was blocked by the desktop window. Run the updated Install-StudentReportCard.bat installer (or press Ctrl+N, open Settings > Pop-ups and redirects, and allow http://localhost:45821), then click Cloud Sync again.");\n\t}`,
    `\tif (code === "auth/popup-blocked" || /popup-blocked/i.test(rawMsg)) {\n\t\treturn new Error(\`Pop-up was blocked by the desktop window. Run the updated Install-StudentReportCard.bat installer (or press Ctrl+N, open Settings > Pop-ups and redirects, and allow \${typeof window !== "undefined" && window.location.origin && window.location.origin !== "null" ? window.location.origin : "http://localhost:45821-45860"}), then click Cloud Sync again.\`);\n\t}`,
    'firebase.ts popup error origin 2'
  );
  patchLog.push('Popup-blocked messages now display the active desktop origin instead of hardcoding port 45821.');

  // Verify embedded scripts parse with zero syntax errors
  const scriptCount = validateHtmlScripts(html, 'Class Report Card Studio.html');
  fs.writeFileSync(path.join(OUT_DIR, 'Class Report Card Studio.html'), html, 'utf8');
  console.log(`Built Class Report Card Studio.html (${html.length} chars, ${scriptCount} scripts syntax-OK)`);
}

// 2. Patch Install-StudentReportCard_bf4602ff.bat -> Install-StudentReportCard.bat (CRLF)
{
  const srcPath = path.join(SRC_DIR, 'Install-StudentReportCard_bf4602ff.bat');
  const raw = fs.readFileSync(srcPath, 'utf8');
  const fixed = toCRLF(raw);
  fs.writeFileSync(path.join(OUT_DIR, 'Install-StudentReportCard.bat'), fixed, 'utf8');
  patchLog.push('Install-StudentReportCard.bat converted from LF-only to Windows CRLF line endings.');
  console.log(`Built Install-StudentReportCard.bat (${Buffer.byteLength(fixed)} bytes, CRLF)`);
}

// 3. Patch Install-StudentReportCard_604487f4.ps1 -> Install-StudentReportCard.ps1 (CRLF)
{
  const srcPath = path.join(SRC_DIR, 'Install-StudentReportCard_604487f4.ps1');
  let ps1 = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');

  // Fix 11: Migration bridge Content-Length safety cap + OPTIONS preflight
  ps1 = replaceExact(
    ps1,
    `                                        $hdrText = [System.Text.Encoding]::ASCII.GetString($hBuf, 0, $hEnd)
                                        $cLen = 0
                                        if ($hdrText -match "(?im)^Content-Length:\\s*(\\d+)") { $cLen = [int]$matches[1] }
                                        $scoreVal = 0
                                        $stuVal = 0
                                        if ($hdrText -match "score=(\\d+)") { $scoreVal = [int]$matches[1] }
                                        if ($hdrText -match "students=(\\d+)") { $stuVal = [int]$matches[1] }
                                        $bodyBuf = New-Object byte[] $cLen
                                        if ($cLen -gt 0) {
                                            $bStart = $hEnd + 4
                                            $copied = [Math]::Min($cLen, $hRead - $bStart)
                                            if ($copied -gt 0) { [Buffer]::BlockCopy($hBuf, $bStart, $bodyBuf, 0, $copied) }
                                            $off = $copied
                                            while ($off -lt $cLen) {
                                                $n = $ns.Read($bodyBuf, $off, $cLen - $off)
                                                if ($n -le 0) { break }
                                                $off += $n
                                            }
                                        }
                                        $resp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK\`r\`nAccess-Control-Allow-Origin: *\`r\`nContent-Length: 2\`r\`nConnection: close\`r\`n\`r\`nok")
                                        $ns.Write($resp, 0, $resp.Length)
                                        $ns.Flush()
                                        $receivedThisPass = $true
                                        if ($scoreVal -gt $bestScore -and $bodyBuf.Length -gt 2) {
                                            $bestScore = $scoreVal
                                            $bestStudents = $stuVal
                                            $bestBytes = $bodyBuf
                                        }`,
    `                                        $hdrText = [System.Text.Encoding]::ASCII.GetString($hBuf, 0, $hEnd)
                                        if ($hdrText -match "^OPTIONS\\s+") {
                                            $optResp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 204 No Content\`r\`nAccess-Control-Allow-Origin: *\`r\`nAccess-Control-Allow-Methods: POST, OPTIONS\`r\`nAccess-Control-Allow-Headers: Content-Type\`r\`nContent-Length: 0\`r\`nConnection: close\`r\`n\`r\`n")
                                            $ns.Write($optResp, 0, $optResp.Length)
                                            $ns.Flush()
                                            continue
                                        }
                                        $cLenLong = 0L
                                        $maxMigBytes = 67108864L
                                        if ($hdrText -match "(?im)^Content-Length:\\s*(\\d+)") { [void][long]::TryParse($matches[1], [ref]$cLenLong) }
                                        if ($cLenLong -lt 0 -or $cLenLong -gt $maxMigBytes) {
                                            $badResp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 413 Payload Too Large\`r\`nAccess-Control-Allow-Origin: *\`r\`nContent-Length: 0\`r\`nConnection: close\`r\`n\`r\`n")
                                            $ns.Write($badResp, 0, $badResp.Length)
                                            $ns.Flush()
                                            continue
                                        }
                                        $cLen = [int]$cLenLong
                                        $scoreVal = 0
                                        $stuVal = 0
                                        if ($hdrText -match "score=(\\d+)") { [void][int]::TryParse($matches[1], [ref]$scoreVal) }
                                        if ($hdrText -match "students=(\\d+)") { [void][int]::TryParse($matches[1], [ref]$stuVal) }
                                        $bodyBuf = New-Object byte[] $cLen
                                        $off = 0
                                        if ($cLen -gt 0) {
                                            $bStart = $hEnd + 4
                                            $copied = [Math]::Min($cLen, $hRead - $bStart)
                                            if ($copied -gt 0) { [Buffer]::BlockCopy($hBuf, $bStart, $bodyBuf, 0, $copied) }
                                            $off = $copied
                                            while ($off -lt $cLen) {
                                                $n = $ns.Read($bodyBuf, $off, $cLen - $off)
                                                if ($n -le 0) { break }
                                                $off += $n
                                            }
                                        }
                                        $completeBody = ($off -eq $cLen)
                                        $resp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK\`r\`nAccess-Control-Allow-Origin: *\`r\`nContent-Length: 2\`r\`nConnection: close\`r\`n\`r\`nok")
                                        $ns.Write($resp, 0, $resp.Length)
                                        $ns.Flush()
                                        $receivedThisPass = $true
                                        if ($completeBody -and $scoreVal -gt $bestScore -and $bodyBuf.Length -gt 2) {
                                            $bestScore = $scoreVal
                                            $bestStudents = $stuVal
                                            $bestBytes = $bodyBuf
                                        }`,
    'ps1 migration bridge Content-Length & OPTIONS'
  );
  patchLog.push('Migration bridge caps Content-Length at 64 MB, handles OPTIONS preflight, and verifies full body read.');

  // Fix 12: C# HandleClient rejects truncated or non-JSON /__otmag_save_state payloads
  ps1 = replaceExact(
    ps1,
    `                    int contentLength = ParseContentLength(headerText);
                    byte[] bodyBytes = new byte[0];
                    if (contentLength > 0 && contentLength <= 64 * 1024 * 1024)
                    {
                        bodyBytes = new byte[contentLength];
                        int bodyStart = headerEnd + 4;
                        int alreadyRead = Math.Min(contentLength, totalRead - bodyStart);
                        if (alreadyRead > 0)
                        {
                            Buffer.BlockCopy(headerBuf, bodyStart, bodyBytes, 0, alreadyRead);
                        }
                        int bodyOffset = alreadyRead;
                        while (bodyOffset < contentLength)
                        {
                            int n = stream.Read(bodyBytes, bodyOffset, contentLength - bodyOffset);
                            if (n <= 0) break;
                            bodyOffset += n;
                        }
                    }`,
    `                    int contentLength = ParseContentLength(headerText);
                    byte[] bodyBytes = new byte[0];
                    bool bodyComplete = (contentLength == 0);
                    if (contentLength > 0 && contentLength <= 64 * 1024 * 1024)
                    {
                        bodyBytes = new byte[contentLength];
                        int bodyStart = headerEnd + 4;
                        int alreadyRead = Math.Min(contentLength, totalRead - bodyStart);
                        if (alreadyRead > 0)
                        {
                            Buffer.BlockCopy(headerBuf, bodyStart, bodyBytes, 0, alreadyRead);
                        }
                        int bodyOffset = alreadyRead;
                        while (bodyOffset < contentLength)
                        {
                            int n = stream.Read(bodyBytes, bodyOffset, contentLength - bodyOffset);
                            if (n <= 0) break;
                            bodyOffset += n;
                        }
                        bodyComplete = (bodyOffset == contentLength);
                    }`,
    'ps1 C# HandleClient track bodyComplete'
  );
  ps1 = replaceExact(
    ps1,
    `                    if (pathOnly == "/__otmag_save_state" && method == "POST")
                    {
                        Interlocked.Exchange(ref _lastPingTicks, DateTime.UtcNow.Ticks);
                        if (bodyBytes.Length > 2)
                        {`,
    `                    if (pathOnly == "/__otmag_save_state" && method == "POST")
                    {
                        Interlocked.Exchange(ref _lastPingTicks, DateTime.UtcNow.Ticks);
                        bool validJsonStart = false;
                        if (bodyComplete && bodyBytes.Length >= 2)
                        {
                            for (int bi = 0; bi < bodyBytes.Length; bi++)
                            {
                                byte b = bodyBytes[bi];
                                if (b == 0x20 || b == 0x09 || b == 0x0D || b == 0x0A || b == 0xEF || b == 0xBB || b == 0xBF) continue;
                                validJsonStart = (b == 0x7B);
                                break;
                            }
                        }
                        if (!bodyComplete || !validJsonStart)
                        {
                            byte[] badPayload = Encoding.UTF8.GetBytes("{\\"ok\\":false,\\"error\\":\\"incomplete_or_invalid_json\\"}");
                            WriteResponse(stream, "400 Bad Request", "application/json; charset=utf-8", badPayload, false);
                            return;
                        }
                        if (bodyBytes.Length >= 2)
                        {`,
    'ps1 C# save_state guard truncated JSON'
  );
  patchLog.push('C# local HTTP server validates complete JSON payloads before overwriting the device state backup.');

  // Fix 13: Check $LASTEXITCODE on csc.exe fallback
  ps1 = replaceExact(
    ps1,
    `            $cscArgs += $tempCsPath
            & $cscExe @cscArgs >$null 2>&1
            if (Test-Path -LiteralPath $exePath -PathType Leaf) {
                $standaloneBuilt = $true
                Unblock-OtMagFile -FilePath $exePath
            }`,
    `            $cscArgs += $tempCsPath
            $cscOutput = & $cscExe @cscArgs 2>&1
            if (($LASTEXITCODE -eq 0) -and (Test-Path -LiteralPath $exePath -PathType Leaf)) {
                $standaloneBuilt = $true
                Unblock-OtMagFile -FilePath $exePath
            } elseif ($cscOutput) {
                Write-Warning ("csc.exe fallback exited with code " + $LASTEXITCODE + ": " + (($cscOutput | Out-String).Trim()))
            }`,
    'ps1 csc.exe LASTEXITCODE check'
  );
  patchLog.push('csc.exe fallback now checks $LASTEXITCODE === 0 so stale EXEs cannot mask failed builds.');

  const ps1Out = toCRLF(ps1);
  fs.writeFileSync(path.join(OUT_DIR, 'Install-StudentReportCard.ps1'), ps1Out, 'utf8');
  console.log(`Built Install-StudentReportCard.ps1 (${Buffer.byteLength(ps1Out)} bytes, CRLF)`);
}

// 4. Copy & validate otmag-initial-data.json
{
  const srcPath = path.join(SRC_DIR, 'otmag-initial-data_8d4fd14f.json');
  const raw = fs.readFileSync(srcPath, 'utf8');
  const parsed = JSON.parse(raw);
  const staleHosts = [
    'dntkpz7g7u2mivxukh6qha-738927929253',
    'rnpfoq4pprm3cfcr6hgaoj-716833510033',
    '26kcsn2feflclfd45m73ud-716833510033',
  ];
  for (const h of staleHosts) {
    if (raw.includes(h)) throw new Error(`Stale URL host found in otmag-initial-data.json: ${h}`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'otmag-initial-data.json'), raw, 'utf8');
  patchLog.push(`otmag-initial-data.json verified (version ${parsed.version ?? 1}, ${Array.isArray(parsed.students) ? parsed.students.length : 0} students, ${Object.keys(parsed.classTermRosters || {}).length} rosters, zero stale URLs).`);
  console.log(`Copied otmag-initial-data.json (${Buffer.byteLength(raw)} bytes, valid JSON)`);
}

// 5. Update LAPTOP-INSTALL.txt (CRLF)
{
  const srcPath = path.join(SRC_DIR, 'LAPTOP-INSTALL_da182b08.txt');
  let txt = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n').trimEnd();
  const changelog = [
    '',
    '',
    'Applied Troubleshooting Fixes (Updated Package):',
    '- Grading: Group Work (20 marks) is now included in Class Score alongside CAT 1 (10),',
    '  CAT 2 (20), and Project Work (100) for a true 150 raw total weighted to 50%.',
    '- Rounding: Report card totals and positions now round each subject Class Score and',
    '  Exams Score identically so rankings always match the printed report card table.',
    '- Rankings: Added floating-point tie tolerance so identical percentage totals always',
    '  receive the exact same class and subject position.',
    '- Performance Trends: Fixed roster key parsing for JSON-encoded class/term/mock keys',
    '  so saved terms and mock examinations appear cleanly in reports.',
    '- Attendance & Imports: Preserved Absent and Late attendance fields during save/load',
    '  and vault recovery, stopped double-counting duplicate import rows, kept school emails',
    '  in normal casing, and allowed 00 scores for CAT 1, CAT 2, and Group Work.',
    '- Voice Entry: Fixed stale student selection when auto-advancing across learners.',
    '- Windows Installer: Converted .bat to CRLF, guarded migration bridge Content-Length',
    '  at 64 MB with OPTIONS support, blocked truncated /__otmag_save_state JSON writes,',
    '  and verified csc.exe exit codes before treating the EXE build as successful.',
    '- Auth Messaging: Pop-up blocked instructions now reference the active desktop origin',
    '  instead of hardcoding port 45821.',
    '',
  ].join('\n');
  const outTxt = toCRLF(txt + changelog);
  fs.writeFileSync(path.join(OUT_DIR, 'LAPTOP-INSTALL.txt'), outTxt, 'utf8');
  console.log(`Built LAPTOP-INSTALL.txt (${Buffer.byteLength(outTxt)} bytes, CRLF)`);
}

console.log('\nApplied fixes:');
for (const entry of patchLog) {
  console.log(' - ' + entry);
}
