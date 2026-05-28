param(
	[string]$OutputPath = "reports\BDLP_Client_State_Report_2026-05-25.docx"
)

$ErrorActionPreference = "Stop"

function Escape-Xml([string]$Value) {
	if ($null -eq $Value) { return "" }
	return $Value.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace('"', "&quot;").Replace("'", "&apos;")
}

function Text-Run([string]$Value, [bool]$Bold = $false) {
	$escaped = Escape-Xml $Value
	$props = if ($Bold) { "<w:rPr><w:b/></w:rPr>" } else { "" }
	return "<w:r>$props<w:t xml:space=`"preserve`">$escaped</w:t></w:r>"
}

function Paragraph([string]$Text, [string]$Style = "Normal") {
	$styleXml = if ($Style -and $Style -ne "Normal") { "<w:pPr><w:pStyle w:val=`"$Style`"/></w:pPr>" } else { "" }
	return "<w:p>$styleXml$(Text-Run $Text)</w:p>"
}

function Bullet([string]$Text) {
	return "<w:p><w:pPr><w:pStyle w:val=`"ListBullet`"/></w:pPr>$(Text-Run $Text)</w:p>"
}

function TableCell([string]$Text, [bool]$Header = $false) {
	$shade = if ($Header) { "<w:shd w:fill=`"D9EAF7`"/>" } else { "" }
	$bold = $Header
	return "<w:tc><w:tcPr><w:tcW w:w=`"2400`" w:type=`"dxa`"/>$shade</w:tcPr><w:p>$(Text-Run $Text $bold)</w:p></w:tc>"
}

function Table([string[]]$Headers, [object[]]$Rows) {
	$xml = "<w:tbl><w:tblPr><w:tblStyle w:val=`"TableGrid`"/><w:tblW w:w=`"0`" w:type=`"auto`"/><w:tblBorders><w:top w:val=`"single`" w:sz=`"4`" w:space=`"0`" w:color=`"9AA8B5`"/><w:left w:val=`"single`" w:sz=`"4`" w:space=`"0`" w:color=`"9AA8B5`"/><w:bottom w:val=`"single`" w:sz=`"4`" w:space=`"0`" w:color=`"9AA8B5`"/><w:right w:val=`"single`" w:sz=`"4`" w:space=`"0`" w:color=`"9AA8B5`"/><w:insideH w:val=`"single`" w:sz=`"4`" w:space=`"0`" w:color=`"D5DDE5`"/><w:insideV w:val=`"single`" w:sz=`"4`" w:space=`"0`" w:color=`"D5DDE5`"/></w:tblBorders></w:tblPr>"
	$xml += "<w:tr>"
	foreach ($header in $Headers) { $xml += TableCell $header $true }
	$xml += "</w:tr>"
	foreach ($row in $Rows) {
		$xml += "<w:tr>"
		foreach ($header in $Headers) {
			$xml += TableCell ([string]$row.$header)
		}
		$xml += "</w:tr>"
	}
	$xml += "</w:tbl>"
	return $xml
}

function Bar([int]$Value) {
	$filled = [Math]::Max(0, [Math]::Min(20, [Math]::Round($Value / 5)))
	$empty = 20 - $filled
	return ("#" * $filled) + ("-" * $empty) + " " + $Value + "%"
}

function Spacer() {
	return "<w:p><w:r><w:t> </w:t></w:r></w:p>"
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
	[pscustomobject]@{ Area = "Live newsletter sending"; CurrentGap = "SMTP/IMAP credentials and real recipient list must be verified in the deployment environment."; PublicRisk = "High"; Needed = "Send test to admin, confirm subscriber consent, send production to small list, review send events." },
	[pscustomobject]@{ Area = "n8n production automation"; CurrentGap = "Workflow import/activation and real run history still need live proof."; PublicRisk = "High"; Needed = "Import n8n-local workflow, activate, run approved item handoff, confirm callback events." },
	[pscustomobject]@{ Area = "WordPress live publishing"; CurrentGap = "Code path and simulator exist, but final real publish target should be proven after credentials are confirmed."; PublicRisk = "High"; Needed = "Publish one approved blog through selected WordPress target and verify resulting URL." },
	[pscustomobject]@{ Area = "Analytics data quality"; CurrentGap = "Recommendation engine is visible, but recommendations need real views/clicks/opens/replies/conversions."; PublicRisk = "Medium"; Needed = "Add connector/manual routine and enter first 2-4 weeks of performance data." },
	[pscustomobject]@{ Area = "Public deployment hardening"; CurrentGap = "Tests cover important hardening, but final domain, SSL, environment variables, backups, and admin access need a launch checklist."; PublicRisk = "High"; Needed = "Run ops checklist in production-like environment." },
	[pscustomobject]@{ Area = "Social live publishing"; CurrentGap = "Social posts are generated and reviewable; live social nodes can remain manual/placeholder for MVP."; PublicRisk = "Medium"; Needed = "Choose manual publish or connect platform-specific automation after blog/newsletter are stable." },
	[pscustomobject]@{ Area = "GPT Image 2"; CurrentGap = "Pending integration."; PublicRisk = "Low for MVP"; Needed = "Add image provider connection when available." }
)

$looseRows = @(
	[pscustomobject]@{ LooseEnd = "Run live smoke checks, not only skipped integration tests"; Impact = "Confirms actual deployed services rather than static code."; Owner = "Ops"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Seed real subscriber list"; Impact = "Newsletter automation cannot prove production value without recipients."; Owner = "Marketing/Ops"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Approve one full package end-to-end"; Impact = "Shows normal user workflow from generation to approval to publish/send."; Owner = "Content lead"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Add second admin and verify backups"; Impact = "Reduces lockout/data loss risk before credentials and publishing."; Owner = "Ops"; Priority = "High" },
	[pscustomobject]@{ LooseEnd = "Add analytics entry discipline"; Impact = "AI recommendations improve only when real performance data is entered."; Owner = "Marketing"; Priority = "Medium" },
	[pscustomobject]@{ LooseEnd = "Document manual social publishing SOP"; Impact = "Keeps social output useful while social API automation is deferred."; Owner = "Marketing"; Priority = "Medium" },
	[pscustomobject]@{ LooseEnd = "Create launch checklist inside the app or docs"; Impact = "Prevents accidental publishing before credentials, subscribers, and backups are ready."; Owner = "Product"; Priority = "Medium" },
	[pscustomobject]@{ LooseEnd = "Keep video hidden from MVP"; Impact = "Avoids distracting from the core lead generation automation loop."; Owner = "Product"; Priority = "Low" }
)

$verificationRows = @(
	[pscustomobject]@{ Check = "Focused refinement tests"; Result = "Passed"; Count = "8 passed"; Notes = "Analytics panel, recipes, readiness, library, funnel, repurposing." },
	[pscustomobject]@{ Check = "Full test suite"; Result = "Passed"; Count = "34 passed / 3 skipped"; Notes = "Skipped checks are intentional local integration tests." },
	[pscustomobject]@{ Check = "Production build"; Result = "Passed"; Count = "Complete"; Notes = "Astro server build completed." },
	[pscustomobject]@{ Check = "Marketing smoke"; Result = "Passed"; Count = "All major flows"; Notes = "Built-output smoke, no dev server." },
	[pscustomobject]@{ Check = "Publish simulator"; Result = "Passed"; Count = "0 warnings"; Notes = "Dry run returned 3 would-mark steps." }
)

$recipeRows = @(
	[pscustomobject]@{ Recipe = "Weekly Blog + Newsletter"; ExpectedItems = "2"; SmokeSaved = "2"; HistoryLinks = "2"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "News Reaction Campaign"; ExpectedItems = "5"; SmokeSaved = "5"; HistoryLinks = "5"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Product/Service Awareness"; ExpectedItems = "5"; SmokeSaved = "5"; HistoryLinks = "5"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Abandoned Lead Follow-up"; ExpectedItems = "6"; SmokeSaved = "6"; HistoryLinks = "6"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Monthly Authority Report"; ExpectedItems = "4"; SmokeSaved = "4"; HistoryLinks = "4"; Status = "Pass" },
	[pscustomobject]@{ Recipe = "Social-only Nurture Sequence"; ExpectedItems = "3"; SmokeSaved = "3"; HistoryLinks = "3"; Status = "Pass" }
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
	[pscustomobject]@{ Capability = "Public Launch Readiness"; Score = "68"; Chart = (Bar 68); Notes = "Strong beta; not public-ready until live ops are proven." }
)

$riskRows = @(
	[pscustomobject]@{ Risk = "Sending newsletters before consent/subscribers are clean"; Level = "High"; Chart = (Bar 90); Mitigation = "Import small consented list, send admin test, then controlled production send." },
	[pscustomobject]@{ Risk = "n8n workflow not activated"; Level = "High"; Chart = (Bar 85); Mitigation = "Import/activate workflow and record a successful automation run." },
	[pscustomobject]@{ Risk = "Publishing to wrong WordPress target"; Level = "High"; Chart = (Bar 80); Mitigation = "Use publish simulator and require selected target verification." },
	[pscustomobject]@{ Risk = "AI recommendations based on little data"; Level = "Medium"; Chart = (Bar 60); Mitigation = "Label early recommendations as directional and collect analytics weekly." },
	[pscustomobject]@{ Risk = "Too much generated content without review capacity"; Level = "Medium"; Chart = (Bar 55); Mitigation = "Batch in 2-week increments and keep approval blockers visible." },
	[pscustomobject]@{ Risk = "AI image/video distraction"; Level = "Low"; Chart = (Bar 30); Mitigation = "Keep video parked and add GPT Image 2 only after core loop is stable." }
)

$roadmapRows = @(
	[pscustomobject]@{ Phase = "1"; Focus = "Prove live publishing"; Deliverable = "One approved blog published to WordPress and one test newsletter sent."; ExitCriteria = "Public URL exists; send event logged; simulator matches real payload." },
	[pscustomobject]@{ Phase = "2"; Focus = "Activate n8n"; Deliverable = "Imported workflow runs against approved queue."; ExitCriteria = "Recorded n8n run and successful Astro callback." },
	[pscustomobject]@{ Phase = "3"; Focus = "Seed lead generation"; Deliverable = "One lead magnet funnel with small consented subscriber list."; ExitCriteria = "Landing page/CTA, welcome email, follow-up email, promo posts reviewed." },
	[pscustomobject]@{ Phase = "4"; Focus = "Collect analytics"; Deliverable = "Views, clicks, opens, replies, conversions entered weekly."; ExitCriteria = "AI next-create recommendation uses real winner/loser data." },
	[pscustomobject]@{ Phase = "5"; Focus = "Public launch hardening"; Deliverable = "Backup/admin/security checklist signed off."; ExitCriteria = "Second admin, fresh backup, no failed sends/publishes, env verified." }
)

$body = ""
$body += Paragraph "BDLP Client Software State Report" "Title"
$body += Paragraph "Generated $generatedAt. Scope: current local repository, latest test/build/smoke verification, and the marketing automation features built so far." "Subtitle"
$body += Spacer
$body += Paragraph "Executive Summary" "Heading1"
$body += Paragraph "BDLP Client is now a strong internal MVP and operator beta for AI marketing automation. The core software loop exists: create campaigns, generate lead funnels, repurpose long-form work, run automation recipes, review generated work, approve content, simulate publish/send effects, and see analytics recommendations across the main operating screens."
$body += Paragraph "It is not yet public-launch ready until live operational proof is completed: SMTP/IMAP newsletter sending, subscriber consent/list health, n8n workflow activation, one real WordPress publish, backups, and second-admin coverage."
$body += Spacer
$body += Paragraph "Overall State At A Glance" "Heading1"
$body += Table @("Area", "State", "PublicReady", "Evidence", "Remaining") $featureRows
$body += Spacer
$body += Paragraph "What Is Good To Go" "Heading1"
$body += Table @("Item", "Why", "Evidence") $goodRows
$body += Spacer
$body += Paragraph "What Is Not Yet Public Ready" "Heading1"
$body += Table @("Area", "CurrentGap", "PublicRisk", "Needed") $notReadyRows
$body += Spacer
$body += Paragraph "Loose Ends To Tighten" "Heading1"
$body += Table @("LooseEnd", "Impact", "Owner", "Priority") $looseRows
$body += Spacer
$body += Paragraph "Verification Results" "Heading1"
$body += Table @("Check", "Result", "Count", "Notes") $verificationRows
$body += Spacer
$body += Paragraph "Chart 1: Capability Maturity" "Heading1"
$body += Table @("Capability", "Score", "Chart", "Notes") $maturityRows
$body += Spacer
$body += Paragraph "Chart 2: Automation Recipe Smoke Results" "Heading1"
$body += Table @("Recipe", "ExpectedItems", "SmokeSaved", "HistoryLinks", "Status") $recipeRows
$body += Spacer
$body += Paragraph "Chart 3: Public Launch Risk" "Heading1"
$body += Table @("Risk", "Level", "Chart", "Mitigation") $riskRows
$body += Spacer
$body += Paragraph "Recommended Finish Plan" "Heading1"
$body += Table @("Phase", "Focus", "Deliverable", "ExitCriteria") $roadmapRows
$body += Spacer
$body += Paragraph "Operator Notes" "Heading1"
$body += Bullet "Treat the app as beta-ready for internal marketing operations now."
$body += Bullet "Do not call it public-ready until live WordPress, newsletter, n8n, backup, and admin checks are proven in the deployment environment."
$body += Bullet "Keep GPT Image 2 and video out of the launch critical path until the content-to-lead loop is boring and repeatable."
$body += Bullet "Run the publish simulator before any live send or publish."
$body += Bullet "Use the Generated Work Library and Review Calendar as the daily operating center."

$documentXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
	<w:body>
		$body
		<w:sectPr>
			<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>
			<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/>
		</w:sectPr>
	</w:body>
</w:document>
"@

$stylesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
	<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:sz w:val="21"/><w:szCs w:val="21"/><w:color w:val="1F2937"/></w:rPr><w:pPr><w:spacing w:after="120"/></w:pPr></w:style>
	<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="38"/><w:color w:val="18324A"/></w:rPr><w:pPr><w:spacing w:after="220"/></w:pPr></w:style>
	<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:qFormat/><w:rPr><w:sz w:val="22"/><w:color w:val="52616F"/></w:rPr><w:pPr><w:spacing w:after="220"/></w:pPr></w:style>
	<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="0F4C81"/></w:rPr><w:pPr><w:spacing w:before="260" w:after="120"/></w:pPr></w:style>
	<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:qFormat/><w:pPr><w:ind w:left="360" w:hanging="180"/></w:pPr></w:style>
	<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="9AA8B5"/><w:left w:val="single" w:sz="4" w:space="0" w:color="9AA8B5"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="9AA8B5"/><w:right w:val="single" w:sz="4" w:space="0" w:color="9AA8B5"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="D5DDE5"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="D5DDE5"/></w:tblBorders></w:tblPr></w:style>
</w:styles>
"@

$contentTypes = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
	<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
	<Default Extension="xml" ContentType="application/xml"/>
	<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
	<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
	<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>
"@

$rels = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
	<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>
"@

$documentRels = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
	<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
	<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>
"@

$settingsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>
"@

$root = Resolve-Path "."
$outFull = Join-Path $root $OutputPath
$outDir = Split-Path $outFull -Parent
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

if (Test-Path $outFull) {
	$archiveName = [System.IO.Path]::GetFileNameWithoutExtension($outFull) + "_" + (Get-Date -Format "HHmmss") + ".docx"
	$outFull = Join-Path $outDir $archiveName
}

Add-Type -AssemblyName System.IO.Compression

function Add-ZipTextEntry($Archive, [string]$Name, [string]$Text) {
	$entry = $Archive.CreateEntry($Name, [System.IO.Compression.CompressionLevel]::Optimal)
	$stream = $entry.Open()
	try {
		$writer = [System.IO.StreamWriter]::new($stream, [System.Text.UTF8Encoding]::new($false))
		try {
			$writer.Write($Text)
		} finally {
			$writer.Dispose()
		}
	} finally {
		$stream.Dispose()
	}
}

$fileStream = [System.IO.File]::Open($outFull, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
try {
	$archive = [System.IO.Compression.ZipArchive]::new($fileStream, [System.IO.Compression.ZipArchiveMode]::Create)
	try {
		Add-ZipTextEntry $archive "[Content_Types].xml" $contentTypes
		Add-ZipTextEntry $archive "_rels/.rels" $rels
		Add-ZipTextEntry $archive "word/document.xml" $documentXml
		Add-ZipTextEntry $archive "word/styles.xml" $stylesXml
		Add-ZipTextEntry $archive "word/settings.xml" $settingsXml
		Add-ZipTextEntry $archive "word/_rels/document.xml.rels" $documentRels
	} finally {
		$archive.Dispose()
	}
} finally {
	$fileStream.Dispose()
}

Write-Host $outFull
