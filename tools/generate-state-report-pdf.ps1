param(
	[string]$OutputPath = "reports\BDLP_Client_State_Report_2026-05-25.pdf"
)

$ErrorActionPreference = "Stop"

function Escape-Pdf([string]$Value) {
	if ($null -eq $Value) { return "" }
	return $Value.Replace("\", "\\").Replace("(", "\(").Replace(")", "\)").Replace("`r", "").Replace("`n", " ")
}

function Wrap-Text([string]$Text, [int]$Width) {
	$words = ($Text -replace "\s+", " ").Trim().Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries)
	$lines = New-Object System.Collections.Generic.List[string]
	$current = ""
	foreach ($word in $words) {
		if ($current.Length -eq 0) {
			$current = $word
		} elseif (($current.Length + 1 + $word.Length) -le $Width) {
			$current = "$current $word"
		} else {
			$lines.Add($current)
			$current = $word
		}
	}
	if ($current.Length -gt 0) { $lines.Add($current) }
	if ($lines.Count -eq 0) { $lines.Add("") }
	return $lines
}

function Bar([int]$Value) {
	$filled = [Math]::Max(0, [Math]::Min(20, [Math]::Round($Value / 5)))
	$empty = 20 - $filled
	return ("#" * $filled) + ("-" * $empty) + " " + $Value + "%"
}

$generatedAt = Get-Date -Format "yyyy-MM-dd HH:mm"

$featureRows = @(
	[pscustomobject]@{ Area = "Campaign Builder"; State = "Working"; PublicReady = "Beta-ready"; Evidence = "Smoke generated 5 items across blog, newsletter, LinkedIn, X, Threads."; Remaining = "Needs real editorial review before public publishing." },
	[pscustomobject]@{ Area = "Lead Magnet + Funnel Builder"; State = "Working"; PublicReady = "Beta-ready"; Evidence = "Smoke generated 7 funnel items and analytics UI is wired."; Remaining = "Needs real subscriber consent, landing page publication path, and conversion tracking." },
	[pscustomobject]@{ Area = "Content Repurposing Engine"; State = "Working"; PublicReady = "Beta-ready"; Evidence = "Smoke generated 13 repurposed items plus 4 image prompts."; Remaining = "Needs more real content samples and reviewer feedback." },
	[pscustomobject]@{ Area = "Automation Recipes"; State = "Working and hardened"; PublicReady = "Beta-ready"; Evidence = "All 6 recipes smoke-tested with exact saved output counts and run history links."; Remaining = "Live n8n execution should be verified after workflow activation." },
	[pscustomobject]@{ Area = "Generated Work Library"; State = "Working"; PublicReady = "Beta-ready"; Evidence = "Unified package and item tracking is covered by tests."; Remaining = "Add filters/export after real volume accumulates." },
	[pscustomobject]@{ Area = "Review Calendar + Approved Queue"; State = "Working"; PublicReady = "Beta-ready"; Evidence = "Smoke moved one generated blog to approved and found it in Approved Queue."; Remaining = "Needs live publishing rehearsal with real credentials." },
	[pscustomobject]@{ Area = "Publish Simulator"; State = "Working"; PublicReady = "Good guardrail"; Evidence = "Smoke dry run returned 0 warnings and 3 would-mark steps."; Remaining = "Keep simulator as required preflight before live sends/publishes." },
	[pscustomobject]@{ Area = "Marketing Readiness Dashboard"; State = "Working"; PublicReady = "Internal ops ready"; Evidence = "Displays WordPress, email, n8n, subscribers, due work, failures, backup/admin."; Remaining = "Live environment values must be confirmed before launch." },
	[pscustomobject]@{ Area = "Analytics Feedback Loop"; State = "Visible across core screens"; PublicReady = "Early beta"; Evidence = "Shared panel shows best channel, source URL, next creation, weak CTA, repurpose next."; Remaining = "Needs real analytics connectors or disciplined manual entry." },
	[pscustomobject]@{ Area = "AI Image / GPT Image 2"; State = "Pending"; PublicReady = "Not ready"; Evidence = "Explicitly excluded from this pass."; Remaining = "Wire GPT Image 2 connection when available." },
	[pscustomobject]@{ Area = "AI Video"; State = "Parked/hidden"; PublicReady = "Not in MVP"; Evidence = "Tests confirm video is hidden from production nav."; Remaining = "Keep parked until core marketing loop is stable." }
)

$goodRows = @(
	[pscustomobject]@{ Item = "Local/built marketing generation flow"; Why = "Campaign, funnel, repurposing, recipes, calendar approval, and simulator all pass smoke."; Evidence = "smoke:marketing passed." },
	[pscustomobject]@{ Item = "Human review model"; Why = "Generated work lands in review/draft states before approval."; Evidence = "Review Calendar and Approved Queue tests pass." },
	[pscustomobject]@{ Item = "Source and quality gates"; Why = "Under-sourced claims stay draft and public references pass."; Evidence = "source-pipeline tests pass." },
	[pscustomobject]@{ Item = "Publish dry run"; Why = "Shows target site, email path, subscribers, n8n callbacks, payload, would-mark steps."; Evidence = "publish-simulator tests and smoke pass." },
	[pscustomobject]@{ Item = "Operational visibility"; Why = "Readiness dashboard and generated library provide one place to see status."; Evidence = "marketing-readiness and generated-work-library tests pass." },
	[pscustomobject]@{ Item = "Recipe duplicate protection"; Why = "Client and server now prevent accidental repeat runs."; Evidence = "automation-recipes tests pass." },
	[pscustomobject]@{ Item = "Production build"; Why = "Astro server build completes."; Evidence = "npm run build passed." }
)

$notReadyRows = @(
	[pscustomobject]@{ Area = "Live newsletter sending"; CurrentGap = "SMTP/IMAP credentials and real recipient list must be verified in deployment."; PublicRisk = "High"; Needed = "Send test to admin, confirm subscriber consent, send production to small list." },
	[pscustomobject]@{ Area = "n8n production automation"; CurrentGap = "Workflow import/activation and real run history still need live proof."; PublicRisk = "High"; Needed = "Import workflow, activate, run approved item handoff, confirm callback events." },
	[pscustomobject]@{ Area = "WordPress live publishing"; CurrentGap = "Code path and simulator exist, but final real publish target should be proven."; PublicRisk = "High"; Needed = "Publish one approved blog through selected WordPress target and verify URL." },
	[pscustomobject]@{ Area = "Analytics data quality"; CurrentGap = "Recommendations need real views/clicks/opens/replies/conversions."; PublicRisk = "Medium"; Needed = "Add connector/manual routine and enter first 2-4 weeks of performance data." },
	[pscustomobject]@{ Area = "Public deployment hardening"; CurrentGap = "Domain, SSL, env vars, backups, and admin access need launch checklist."; PublicRisk = "High"; Needed = "Run ops checklist in production-like environment." },
	[pscustomobject]@{ Area = "Social live publishing"; CurrentGap = "Social posts are generated; live social nodes can remain manual/placeholder for MVP."; PublicRisk = "Medium"; Needed = "Choose manual publish or connect platform automation later." },
	[pscustomobject]@{ Area = "GPT Image 2"; CurrentGap = "Pending integration."; PublicRisk = "Low for MVP"; Needed = "Add image provider connection when available." }
)

$looseRows = @(
	[pscustomobject]@{ LooseEnd = "Run live smoke checks, not only skipped integration tests"; Impact = "Confirms actual deployed services rather than static code."; Owner = "Ops"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Seed real subscriber list"; Impact = "Newsletter automation cannot prove production value without recipients."; Owner = "Marketing/Ops"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Approve one full package end-to-end"; Impact = "Shows workflow from generation to approval to publish/send."; Owner = "Content lead"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Add second admin and verify backups"; Impact = "Reduces lockout/data loss risk."; Owner = "Ops"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Add analytics entry discipline"; Impact = "AI recommendations improve only when real performance data is entered."; Owner = "Marketing"; Priority = "Medium" },
	[pscustomobject]@{ LooseEnd = "Document manual social publishing SOP"; Impact = "Keeps social useful while API automation is deferred."; Owner = "Marketing"; Priority = "Medium" },
	[pscustomobject]@{ LooseEnd = "Create launch checklist"; Impact = "Prevents publishing before credentials, subscribers, and backups are ready."; Owner = "Product"; Priority = "Medium" },
	[pscustomobject]@{ LooseEnd = "Keep video hidden from MVP"; Impact = "Avoids distraction from core lead generation automation."; Owner = "Product"; Priority = "Low" }
)

$verificationRows = @(
	[pscustomobject]@{ Check = "Focused refinement tests"; Result = "Passed"; Count = "8 passed"; Notes = "Analytics panel, recipes, readiness, library, funnel, repurposing." },
	[pscustomobject]@{ Check = "Full test suite"; Result = "Passed"; Count = "34 passed / 3 skipped"; Notes = "Skipped checks are intentional local integration tests." },
	[pscustomobject]@{ Check = "Production build"; Result = "Passed"; Count = "Complete"; Notes = "Astro server build completed." },
	[pscustomobject]@{ Check = "Marketing smoke"; Result = "Passed"; Count = "All major flows"; Notes = "Built-output smoke, no dev server." },
	[pscustomobject]@{ Check = "Publish simulator"; Result = "Passed"; Count = "0 warnings"; Notes = "Dry run returned 3 would-mark steps." }
)

$recipeRows = @(
	[pscustomobject]@{ Recipe = "Weekly Blog + Newsletter"; Expected = "2"; Saved = "2"; History = "2"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "News Reaction Campaign"; Expected = "5"; Saved = "5"; History = "5"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Product/Service Awareness"; Expected = "5"; Saved = "5"; History = "5"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Abandoned Lead Follow-up"; Expected = "6"; Saved = "6"; History = "6"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Monthly Authority Report"; Expected = "4"; Saved = "4"; History = "4"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Social-only Nurture Sequence"; Expected = "3"; Saved = "3"; History = "3"; Status = "Pass" }
)

$maturityRows = @(
	[pscustomobject]@{ Capability = "Campaign Builder"; Score = "85"; Chart = (Bar 85); Notes = "Built and smoke-tested." },
	[pscustomobject]@{ Capability = "Lead Funnel Builder"; Score = "82"; Chart = (Bar 82); Notes = "Built and smoke-tested; live conversion data needed." },
	[pscustomobject]@{ Capability = "Repurposing Engine"; Score = "88"; Chart = (Bar 88); Notes = "High leverage and smoke-tested." },
	[pscustomobject]@{ Capability = "Automation Recipes"; Score = "86"; Chart = (Bar 86); Notes = "All six flows validate; live n8n remains." },
	[pscustomobject]@{ Capability = "Review/Approval Ops"; Score = "84"; Chart = (Bar 84); Notes = "Good operational center." },
	[pscustomobject]@{ Capability = "Live Newsletter Ops"; Score = "55"; Chart = (Bar 55); Notes = "Needs SMTP/subscriber proof." },
	[pscustomobject]@{ Capability = "Live WordPress Ops"; Score = "65"; Chart = (Bar 65); Notes = "Connection path exists; final live publish proof needed." },
	[pscustomobject]@{ Capability = "Live n8n Ops"; Score = "58"; Chart = (Bar 58); Notes = "Token/workflow exist; live runs need proof." },
	[pscustomobject]@{ Capability = "Analytics Learning Loop"; Score = "62"; Chart = (Bar 62); Notes = "UI/recommendation exists; real data needed." },
	[pscustomobject]@{ Capability = "Public Launch Readiness"; Score = "68"; Chart = (Bar 68); Notes = "Strong beta; live ops remain." }
)

$riskRows = @(
	[pscustomobject]@{ Risk = "Sending newsletters before consent/subscribers are clean"; Level = "High"; Chart = (Bar 90); Mitigation = "Import consented list, send admin test, then controlled production send." },
	[pscustomobject]@{ Risk = "n8n workflow not activated"; Level = "High"; Chart = (Bar 85); Mitigation = "Import/activate workflow and record successful automation run." },
	[pscustomobject]@{ Risk = "Publishing to wrong WordPress target"; Level = "High"; Chart = (Bar 80); Mitigation = "Use publish simulator and require selected target verification." },
	[pscustomobject]@{ Risk = "AI recommendations based on little data"; Level = "Medium"; Chart = (Bar 60); Mitigation = "Label early recommendations as directional and collect analytics weekly." },
	[pscustomobject]@{ Risk = "Too much generated content without review capacity"; Level = "Medium"; Chart = (Bar 55); Mitigation = "Batch in 2-week increments and keep approval blockers visible." },
	[pscustomobject]@{ Risk = "AI image/video distraction"; Level = "Low"; Chart = (Bar 30); Mitigation = "Keep video parked and add GPT Image 2 after core loop stabilizes." }
)

$roadmapRows = @(
	[pscustomobject]@{ Phase = "1"; Focus = "Prove live publishing"; Deliverable = "One approved blog published and one test newsletter sent."; Exit = "Public URL exists; send event logged; simulator matches payload." },
	[pscustomobject]@{ Phase = "2"; Focus = "Activate n8n"; Deliverable = "Imported workflow runs against approved queue."; Exit = "Recorded n8n run and successful Astro callback." },
	[pscustomobject]@{ Phase = "3"; Focus = "Seed lead generation"; Deliverable = "One lead magnet funnel with small consented subscriber list."; Exit = "Landing page, emails, and promo posts reviewed." },
	[pscustomobject]@{ Phase = "4"; Focus = "Collect analytics"; Deliverable = "Views/clicks/opens/replies/conversions entered weekly."; Exit = "AI recommendation uses real winner/loser data." },
	[pscustomobject]@{ Phase = "5"; Focus = "Public launch hardening"; Deliverable = "Backup/admin/security checklist signed off."; Exit = "Second admin, fresh backup, no failures, env verified." }
)

$script:Pages = New-Object System.Collections.Generic.List[string]
$script:Content = New-Object System.Text.StringBuilder
$script:Y = 560
$pageWidth = 792
$left = 36

function New-Page {
	if ($script:Content.Length -gt 0) {
		$script:Pages.Add($script:Content.ToString())
	}
	$script:Content = New-Object System.Text.StringBuilder
	$script:Y = 560
}

function Ensure-Space([double]$Needed) {
	if (($script:Y - $Needed) -lt 36) { New-Page }
}

function Add-Text([string]$Text, [double]$X, [double]$Y, [int]$Size = 9, [string]$Font = "F1") {
	$escaped = Escape-Pdf $Text
	[void]$script:Content.AppendLine("BT /$Font $Size Tf 1 0 0 1 $X $Y Tm ($escaped) Tj ET")
}

function Add-Heading([string]$Text, [int]$Level = 1) {
	$size = if ($Level -eq 0) { 22 } else { 15 }
	Ensure-Space 28
	Add-Text $Text $left $script:Y $size "F1"
	$script:Y -= if ($Level -eq 0) { 30 } else { 22 }
}

function Add-Para([string]$Text) {
	$lines = Wrap-Text $Text 132
	Ensure-Space (12 * $lines.Count + 6)
	foreach ($line in $lines) {
		Add-Text $line $left $script:Y 9 "F1"
		$script:Y -= 12
	}
	$script:Y -= 6
}

function Add-Bullet([string]$Text) {
	$lines = Wrap-Text $Text 124
	Ensure-Space (12 * $lines.Count)
	Add-Text "- $($lines[0])" $left $script:Y 9 "F1"
	$script:Y -= 12
	for ($i = 1; $i -lt $lines.Count; $i++) {
		Add-Text "  $($lines[$i])" $left $script:Y 9 "F1"
		$script:Y -= 12
	}
}

function Add-Table([string[]]$Headers, [int[]]$Widths, [object[]]$Rows) {
	$separator = "+" + (($Widths | ForEach-Object { "-" * ($_ + 2) }) -join "+") + "+"
	$headerLine = "|"
	for ($i = 0; $i -lt $Headers.Count; $i++) {
		$headerLine += " " + $Headers[$i].PadRight($Widths[$i]).Substring(0, $Widths[$i]) + " |"
	}
	Ensure-Space 36
	Add-Text $separator $left $script:Y 7 "F2"; $script:Y -= 9
	Add-Text $headerLine $left $script:Y 7 "F2"; $script:Y -= 9
	Add-Text $separator $left $script:Y 7 "F2"; $script:Y -= 9
	foreach ($row in $Rows) {
		$wrapped = @()
		$maxLines = 1
		for ($i = 0; $i -lt $Headers.Count; $i++) {
			$cellLines = Wrap-Text ([string]$row.($Headers[$i])) $Widths[$i]
			$wrapped += ,$cellLines
			if ($cellLines.Count -gt $maxLines) { $maxLines = $cellLines.Count }
		}
		Ensure-Space ($maxLines * 9 + 12)
		for ($lineIndex = 0; $lineIndex -lt $maxLines; $lineIndex++) {
			$line = "|"
			for ($i = 0; $i -lt $Headers.Count; $i++) {
				$value = if ($lineIndex -lt $wrapped[$i].Count) { [string]$wrapped[$i][$lineIndex] } else { "" }
				$line += " " + $value.PadRight($Widths[$i]).Substring(0, $Widths[$i]) + " |"
			}
			Add-Text $line $left $script:Y 7 "F2"
			$script:Y -= 9
		}
		Add-Text $separator $left $script:Y 7 "F2"
		$script:Y -= 9
	}
	$script:Y -= 8
}

Add-Heading "BDLP Client Software State Report" 0
Add-Para "Generated $generatedAt. Scope: current local repository, latest test/build/smoke verification, and the marketing automation features built so far."
Add-Heading "Executive Summary"
Add-Para "BDLP Client is now a strong internal MVP and operator beta for AI marketing automation. The core software loop exists: create campaigns, generate lead funnels, repurpose long-form work, run automation recipes, review generated work, approve content, simulate publish/send effects, and see analytics recommendations across the main operating screens."
Add-Para "It is not yet public-launch ready until live operational proof is completed: SMTP/IMAP newsletter sending, subscriber consent/list health, n8n workflow activation, one real WordPress publish, backups, and second-admin coverage."

Add-Heading "Overall State At A Glance"
Add-Table @("Area", "State", "PublicReady", "Evidence", "Remaining") @(23, 16, 13, 37, 34) $featureRows
Add-Heading "What Is Good To Go"
Add-Table @("Item", "Why", "Evidence") @(34, 72, 35) $goodRows
Add-Heading "What Is Not Yet Public Ready"
Add-Table @("Area", "CurrentGap", "PublicRisk", "Needed") @(28, 49, 11, 49) $notReadyRows
Add-Heading "Loose Ends To Tighten"
Add-Table @("LooseEnd", "Impact", "Owner", "Priority") @(44, 57, 16, 10) $looseRows
Add-Heading "Verification Results"
Add-Table @("Check", "Result", "Count", "Notes") @(32, 12, 19, 67) $verificationRows
Add-Heading "Chart 1: Capability Maturity"
Add-Table @("Capability", "Score", "Chart", "Notes") @(31, 6, 28, 62) $maturityRows
Add-Heading "Chart 2: Automation Recipe Smoke Results"
Add-Table @("Recipe", "Expected", "Saved", "History", "Status") @(42, 10, 8, 9, 8) $recipeRows
Add-Heading "Chart 3: Public Launch Risk"
Add-Table @("Risk", "Level", "Chart", "Mitigation") @(52, 9, 28, 55) $riskRows
Add-Heading "Recommended Finish Plan"
Add-Table @("Phase", "Focus", "Deliverable", "Exit") @(6, 28, 55, 55) $roadmapRows
Add-Heading "Operator Notes"
Add-Bullet "Treat the app as beta-ready for internal marketing operations now."
Add-Bullet "Do not call it public-ready until live WordPress, newsletter, n8n, backup, and admin checks are proven in the deployment environment."
Add-Bullet "Keep GPT Image 2 and video out of the launch critical path until the content-to-lead loop is boring and repeatable."
Add-Bullet "Run the publish simulator before any live send or publish."
Add-Bullet "Use the Generated Work Library and Review Calendar as the daily operating center."
New-Page

$objects = New-Object System.Collections.Generic.List[string]
$objects.Add("<< /Type /Catalog /Pages 2 0 R >>")
$pageRefs = New-Object System.Collections.Generic.List[string]
$contentObjectIds = New-Object System.Collections.Generic.List[int]
for ($i = 0; $i -lt $script:Pages.Count; $i++) {
	$pageObjectId = 5 + ($i * 2)
	$contentObjectId = $pageObjectId + 1
	$pageRefs.Add("$pageObjectId 0 R")
	$contentObjectIds.Add($contentObjectId)
}
$objects.Add("<< /Type /Pages /Kids [ $($pageRefs -join ' ') ] /Count $($script:Pages.Count) >>")
$objects.Add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
$objects.Add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")
for ($i = 0; $i -lt $script:Pages.Count; $i++) {
	$pageObjectId = 5 + ($i * 2)
	$contentObjectId = $pageObjectId + 1
	$objects.Add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 $pageWidth 612] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents $contentObjectId 0 R >>")
	$content = $script:Pages[$i]
	$length = [System.Text.Encoding]::ASCII.GetByteCount($content)
	$objects.Add("<< /Length $length >>`nstream`n$content`nendstream")
}

$outFull = Join-Path (Resolve-Path ".") $OutputPath
$outDir = Split-Path $outFull -Parent
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
if (Test-Path $outFull) { Remove-Item -LiteralPath $outFull -Force }

$builder = New-Object System.Text.StringBuilder
[void]$builder.Append("%PDF-1.4`n")
$offsets = New-Object System.Collections.Generic.List[int]
for ($i = 0; $i -lt $objects.Count; $i++) {
	$offsets.Add([System.Text.Encoding]::ASCII.GetByteCount($builder.ToString()))
	$id = $i + 1
	[void]$builder.Append("$id 0 obj`n$($objects[$i])`nendobj`n")
}
$xrefOffset = [System.Text.Encoding]::ASCII.GetByteCount($builder.ToString())
[void]$builder.Append("xref`n0 $($objects.Count + 1)`n")
[void]$builder.Append("0000000000 65535 f `n")
foreach ($offset in $offsets) {
	[void]$builder.Append($offset.ToString("0000000000") + " 00000 n `n")
}
[void]$builder.Append("trailer`n<< /Size $($objects.Count + 1) /Root 1 0 R >>`nstartxref`n$xrefOffset`n%%EOF`n")

[System.IO.File]::WriteAllBytes($outFull, [System.Text.Encoding]::ASCII.GetBytes($builder.ToString()))
Write-Host $outFull
