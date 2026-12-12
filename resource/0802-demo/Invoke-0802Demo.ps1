#requires -Version 7.2
[CmdletBinding()]
param(
    [ValidateSet('Inspect','Prepare','Publish','Verify','Restore')]
    [string] $Action = 'Inspect',
    [uri] $Gateway = 'https://localhost:8041/',
    [guid] $ExpectedDraftId,
    [int] $ExpectedVersion,
    [string] $ExpectedBindingRevision,
    [int] $RestoreVersion,
    [switch] $SkipCertificateCheck
)

# One-time commissioning of the existing 0802 demo. All writes go through the two owning APIs.
$ErrorActionPreference = 'Stop'
if ($Gateway.Scheme -ne 'https' -or $Gateway.UserInfo -or $Gateway.PathAndQuery -ne '/' -or $Gateway.Fragment) {
    throw 'Supply an HTTPS gateway origin.'
}
if (!$Gateway.IsLoopback -and $SkipCertificateCheck) { throw 'A remote deployment requires a trusted certificate.' }
if (!$env:EARLY_WARNING_DEMO_TOKEN) { throw 'Set EARLY_WARNING_DEMO_TOKEN to the operator access token in this process.' }
$site = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'installation.json') | ConvertFrom-Json
$rootId = $site.collectionAsset.id
$equipment = '/api/v1/equipment'
$catalog = "$equipment/parameter-catalog"
$screens = '/api/v1/early-warning/screens'
$screen = "$screens/$($site.screenId)"
$bindings = "$screen/bindings"

function Invoke-DemoRequest {
    param([string]$Path, [string]$Method = 'GET', $Body)
    $argsForRequest = @{
        Uri = [uri]::new($Gateway, $Path)
        Method = $Method
        Headers = @{ Authorization = "Bearer $env:EARLY_WARNING_DEMO_TOKEN" }
        SkipCertificateCheck = $SkipCertificateCheck.IsPresent
        MaximumRedirection = 0
        TimeoutSec = 45
    }
    if ($null -ne $Body) {
        $argsForRequest.ContentType = 'application/json; charset=utf-8'
        $argsForRequest.Body = ConvertTo-Json -InputObject $Body -Depth 18 -Compress
    }
    try {
        $result = Invoke-RestMethod @argsForRequest
        return $result
    } catch {
        $status = [int]$_.Exception.Response.StatusCode
        $reason = ''
        try {
            $problem = $_.ErrorDetails.Message | ConvertFrom-Json
            $reason = @($problem.code; $problem.title; $problem.issues | ForEach-Object { "$($_.key) $($_.code)" }) -join ' '
        } catch {}
        throw "$Method $Path failed ($status) $reason"
    }
}

function Assert-DemoState([bool]$Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
}

function Get-DemoIndex($Rows, [string]$Field) {
    $index = @{}
    foreach ($row in $Rows) {
        $key = [string]$row.$Field
        Assert-DemoState ($key -and !$index.ContainsKey($key)) "Missing or duplicate $Field $key."
        $index[$key] = $row
    }
    return $index
}

function Get-CatalogDigest([string]$Value) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($Value.ReplaceLineEndings("`n"))
    return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).Substring(0, 16)
}

function Assert-TagIdentity($Tag, $Signal) {
    Assert-DemoState ($Tag.id -eq $Signal.tagId -and $Tag.name -ceq $Signal.tagName -and
        $Tag.assetId -eq $rootId -and $Tag.opcServerId -eq $Signal.serverId -and $Tag.address -ceq $Signal.address -and
        $Tag.dataType -eq 'Float' -and $Tag.isActive -and $Tag.accessMode -in @('Read','ReadWrite') -and
        $Tag.collectionMode -in @('Subscription','SubscriptionAndPolling') -and
        (!$Tag.engineeringUnits -or $Tag.engineeringUnits -ceq $Signal.unit)) "Unexpected source for $($Signal.parameterKey)."
}

function Set-MissingTagUnit($Tag, $Signal) {
    if ($Tag.engineeringUnits) { return }
    $current = @(Invoke-DemoRequest "$equipment/opc/assets/$rootId/tags" | Where-Object id -eq $Signal.tagId)
    Assert-DemoState ($current.Count -eq 1 -and $null -ne $Tag.PSObject.Properties['pinnedOpcServerId'] -and
        (ConvertTo-Json $current[0] -Depth 8 -Compress) -ceq (ConvertTo-Json $Tag -Depth 8 -Compress)) "Tag $($Signal.tagId) changed during preparation."
    # Updating only the missing unit must not turn an inherited server into a pinned one.
    $update = @{ opcServerId = $Tag.pinnedOpcServerId; engineeringUnits = $Signal.unit }
    foreach ($key in @('name','description','address','dataType','accessMode','samplingInterval','publishingInterval',
        'queueSize','discardOldest','deadBandType','deadBandValue','rawMin','rawMax','engineeringMin','engineeringMax',
        'requiresDurableEventDelivery','isActive','collectionMode','pollingIntervalMs','historyBufferSizeBytes','expression')) {
        Assert-DemoState ($null -ne $Tag.PSObject.Properties[$key]) "Missing Tag field $key."
        $update[$key] = $Tag.$key
    }
    $saved = Invoke-DemoRequest "$equipment/opc/assets/$rootId/tags/$($Tag.id)" PUT $update
    Assert-TagIdentity $saved $Signal
    Assert-DemoState ($saved.engineeringUnits -ceq $Signal.unit -and $saved.pinnedOpcServerId -eq $Tag.pinnedOpcServerId) 'Tag metadata changed.'
}

function Get-DemoTemplateName($Type) { return "煤制烯烃 · $($Type.name)运行参数" }

function Get-DemoTemplateItems($Type) {
    $order = 0
    foreach ($item in $Type.parameters) {
        $order++
        $dataType = if ($signals.ContainsKey($item.parameterKey)) { 'Float' } else { $null }
        @{ id = 0; key = $item.parameterKey; nameZh = $item.name; engineeringUnit = $item.unit
           expectedDataType = $dataType; role = 'ProcessValue'; defaultAggregation = 'Current'
           isRequired = $item.required; sortOrder = $order }
    }
}

function Assert-Template($Template, $Type) {
    $items = Get-DemoIndex $Template.items 'key'
    Assert-DemoState ($Template.isEnabled -and $Template.targetAssetNodeTypeCode -eq 'equipment' -and
        $items.Count -eq $Type.parameters.Count -and $Template.description -ceq "early-warning/coal-to-olefins/$($Type.sceneTypeKey)") "Template conflict for $($Type.name)."
    foreach ($p in Get-DemoTemplateItems $Type) {
        $item = $items[$p.key]
        Assert-DemoState ($item.key -ceq $p.key -and $item.engineeringUnit -ceq $p.engineeringUnit -and
            $item.expectedDataType -eq $p.expectedDataType -and $item.isRequired -eq $p.isRequired -and
            $item.role -eq $p.role -and $item.defaultAggregation -eq $p.defaultAggregation) "Template mismatch for $($p.key)."
    }
}

function Get-SiteAssets {
    $all = @(Invoke-DemoRequest "$equipment/assets?includeRetired=true")
    $root = @($all | Where-Object id -eq $rootId)
    Assert-DemoState ($root.Count -eq 1 -and $root[0].code -ceq $site.collectionAsset.code -and
        $root[0].assetNodeTypeCode -eq 'unit' -and $root[0].isEnabled -and !$root[0].retiredAt -and $root[0].scopeCode) 'Unexpected asset root.'
    $index = Get-DemoIndex @($all | Where-Object { $_.parentId -eq $rootId -or $_.id -eq $rootId }) 'code'
    foreach ($row in $devices) {
        $asset = $index[$row.assetCode]
        if ($row.existingAssetId) {
            Assert-DemoState ($asset.id -eq $row.existingAssetId) "Existing device changed for $($row.assetCode)."
        } else {
            $model = $modelKeys[$row.anchorKey]
            Assert-DemoState (!$index.ContainsKey($model)) "Asset $model already exists. Check its ownership."
            Assert-DemoState ($row.assetCode -ceq "EW0802-$model") "Unexpected asset code for $model."
        }
        if ($asset) {
            Assert-DemoState ($asset.isEnabled -and !$asset.retiredAt -and $asset.assetNodeTypeCode -eq 'equipment' -and
                $asset.scopeCode -eq $root[0].scopeCode -and $asset.code -ceq $row.assetCode -and
                ($row.existingAssetId -or $asset.nameZh -ceq $row.displayName)) "Conflicting asset $($row.assetCode)."
        }
    }
    return $index
}

function Get-ExpectedPoints($Draft) {
    $nodes = Get-DemoIndex $Draft.bindings.plan.instances 'anchorKey'
    $links = Get-DemoIndex $Draft.bindings.scenes 'sceneKey'
    foreach ($signal in $site.measurements) {
        $node = $nodes[$signal.anchorKey]
        $link = $links[$node.sceneKey]
        $template = $templates[$node.sceneTypeKey]
        $item = $template.items | Where-Object key -CEQ $signal.parameterKey
        Assert-DemoState ($node.inService -and $node.collectionAssetId -eq $rootId -and
            $link.assetId -eq $assets[$rows[$node.anchorKey].assetCode].id -and $link.parameterTemplateId -eq $template.id -and $item.id) "Unexpected owner for $($signal.parameterKey)."
        [pscustomobject]@{ sceneKey=$node.sceneKey; assetId=$link.assetId; templateId=$template.id; itemId=$item.id
            key=$signal.parameterKey; tagId=$signal.tagId; serverId=$signal.serverId; unit=$signal.unit; modelKey=$modelKeys[$node.anchorKey] }
    }
}

function New-SitePlan {
    $assignments = @()
    $plannedIds = @()
    foreach ($row in $site.instances) {
        $key = $row.anchorKey
        $type = $types[$anchors[$key].sceneTypeKey]
        $device = $type.kind -eq 'equipment'
        $asset = if ($row.assetCode) { $assets[$row.assetCode] }
        $selected = @($site.measurements | Where-Object anchorKey -CEQ $key)
        $enabled = !$device -or $selected.Count -gt 0
        $ownerTemplate = $templates[$type.sceneTypeKey]
        $optional = @($type.parameters | Where-Object { !$_.required -and $_.parameterKey -cin $selected.parameterKey } | ForEach-Object parameterKey)
        if ($device) {
            Assert-DemoState ($asset.id -gt 0) "Asset missing at $key."
            $plannedIds += $asset.id
        }
        $assignments += [ordered]@{
            reference = $key; parentReference = $row.parent; sceneTypeKey = $type.sceneTypeKey; anchorKey = $key
            displayName = $row.displayName; sortOrder = $assignments.Count; inService = $enabled
            assetId = $asset.id; parameterTemplateId = $ownerTemplate.id; optionalParameters = $optional
            collectionAssetId = if ($selected.Count) { $rootId } else { $null }
        }
    }
    return @{ draftId = $draft.draftId; templateRevision = $definition.revision
        instances = $assignments; plannedEquipmentAssetIds = $plannedIds }
}

function Assert-SitePlan($Draft, $Expected) {
    $plan = $Draft.bindings.plan
    $nodes = Get-DemoIndex $plan.instances 'anchorKey'
    $targets = Get-DemoIndex $Draft.bindings.scenes 'sceneKey'
    Assert-DemoState ($nodes.Count -eq $Expected.instances.Count -and $targets.Count -eq 15 -and !$Draft.bindings.hazards.Count -and
        $plan.templateRevision -ceq $Expected.templateRevision -and
        !(Compare-Object $plan.plannedEquipmentAssetIds $Expected.plannedEquipmentAssetIds)) 'Unexpected site inventory or revision.'
    foreach ($item in $Expected.instances) {
        $node = $nodes[$item.anchorKey]
        $target = $targets[$node.sceneKey]
        $parentId = if ($item.parentReference) { $nodes[$item.parentReference].sceneInstanceId }
        Assert-DemoState ($node.sceneTypeKey -ceq $item.sceneTypeKey -and $node.parentInstanceId -eq $parentId -and
            $node.displayName -ceq $item.displayName -and $node.sortOrder -eq $item.sortOrder -and !$node.displaySource -and
            $node.inService -eq $item.inService -and $node.collectionAssetId -eq $item.collectionAssetId -and
            $target.assetId -eq $item.assetId -and $target.parameterTemplateId -eq $item.parameterTemplateId -and
            ($node.optionalParameters -join '|') -ceq ($item.optionalParameters -join '|')) "Instance drift at $($item.anchorKey)."
    }
}

function Get-SiteRequirements($Draft, $Points) {
    $result = Invoke-DemoRequest "$bindings/draft/$($Draft.draftId)/opc-bindings/requirements"
    Assert-DemoState ($result.rows.Count -eq $Points.Count) 'Unexpected number of requested points.'
    $byKey = Get-DemoIndex $result.rows 'parameterKey'
    foreach ($point in $Points) {
        $row = $byKey[$point.key]
        Assert-DemoState ($row.sceneKeys.Count -eq 1 -and $row.sceneKeys[0] -ceq $point.sceneKey -and
            $row.templateId -eq $point.templateId -and $row.templateItemId -eq $point.itemId -and
            $row.assetId -eq $point.assetId -and $row.collectionAssetId -eq $rootId -and $row.unit -ceq $point.unit -and
            (($row.status -eq 'bound' -and $row.currentTagId -eq $point.tagId) -or
             ($row.status -eq 'unbound' -and $null -eq $row.currentTagId))) "Unexpected binding for $($point.key) [$($row.status)]."
    }
    return $byKey
}

function Connect-SiteMeasurements($Draft, $Points) {
    $existing = Get-SiteRequirements $Draft $Points
    $edits = @()
    foreach ($point in $Points) {
        $row = $existing[$point.key]
        if ($row.status -eq 'bound') { continue }
        $edits += @{ assetNodeId=$point.assetId; templateId=$point.templateId; templateItemId=$point.itemId
            newTagId=$point.tagId; expected=@{ oldTagId=$null; bindingId=$row.bindingId; bindingUpdatedAt=$row.bindingUpdatedAt } }
    }
    if (!$edits.Count) { return }
    $preview = Invoke-DemoRequest "$catalog/bindings/batch/preview" POST @{
        sourceContext = "ew0802/$($site.screenId)/$($Draft.draftId)"; rows = $edits
    }
    Assert-DemoState ($preview.batchId -and !$preview.issues.Count -and $preview.rows.Count -eq $edits.Count) "Preview failed $($preview.issues.code -join ',')."
    foreach ($edit in $edits) {
        $matched = @($preview.rows | Where-Object { $_.assetNodeId -eq $edit.assetNodeId -and $_.templateId -eq $edit.templateId -and
            $_.templateItemId -eq $edit.templateItemId -and $_.newTagId -eq $edit.newTagId -and !$_.oldTagId -and !$_.issueCode })
        Assert-DemoState ($matched.Count -eq 1) 'Unexpected change in batch preview.'
    }
    Assert-DemoState ((Invoke-DemoRequest "$bindings/draft").draftId -eq $Draft.draftId) 'Draft changed during preview.'
    Write-Host "Equipment batch $($preview.batchId)"
    $receipt = Invoke-DemoRequest "$catalog/bindings/batch/apply" POST @{batchId=$preview.batchId}
    Assert-DemoState ($receipt.status -eq 'applied' -and $receipt.batchId -eq $preview.batchId) 'Equipment batch not confirmed.'
}

function Test-SiteRuntime($Draft, $Points, $Version) {
    $live = Invoke-DemoRequest "$screen/runtime-config"
    Assert-DemoState ($live.screen.activeVersion -eq $Version -and $live.templateRevision -ceq $definition.revision -and
        !$live.issues.Count -and $live.points.Count -eq $Points.Count -and $live.instances.Count -eq 10 -and
        $live.cards.Count -eq 6 -and $live.scenes.Count -eq 3) 'Unexpected published runtime.'
    foreach ($point in $Points) {
        $key = $point.sceneKey
        $model = $point.modelKey
        $focus = Invoke-DemoRequest "$screen/runtime-config/instances/$key"
        $typeKey = $anchors[$signals[$point.key].anchorKey].sceneTypeKey
        $expectedCards = @($cardCatalog.cards | Where-Object {
            $_.source.sceneKey -ceq $typeKey -and $_.source.parameterKey -ceq $point.key
        } | ForEach-Object id)
        foreach ($view in @($live,$focus)) {
            $owner = @($view.scenes | Where-Object sceneKey -CEQ $key)
            $actualCards = @($view.cards | Where-Object {
                $_.sceneKey -ceq $key -and $_.parameterKey -ceq $point.key
            } | ForEach-Object id)
            Assert-DemoState ($owner.Count -eq 1 -and $owner[0].assetId -eq $point.assetId -and
                $owner[0].parameterTemplateId -eq $point.templateId -and $expectedCards.Count -and
                !(Compare-Object $expectedCards $actualCards -CaseSensitive)) "Owner or cards changed at $key/$($point.key)."
            $matches = @($view.points | Where-Object { $_.sceneKey -ceq $key -and $_.parameterKey -ceq $point.key -and
                $_.tagId -eq $point.tagId -and $_.serverId -eq $point.serverId -and $_.unit -ceq $point.unit -and
                $_.bindingStatus -eq 'bound' -and $_.referenceRevision })
            Assert-DemoState ($matches.Count -eq 1 -and $view.modelScenes.$model -ceq $key) "Runtime identity changed for $key/$($point.key)."
        }
        Assert-DemoState ($focus.screen.activeVersion -eq $Version -and $focus.instances.Count -eq 1 -and
            !@($focus.points | Where-Object sceneKey -CNE $key).Count -and !$focus.issues.Count) "Mixed device at $key."
    }
    $active = Get-DemoIndex $live.instances 'anchorKey'
    Assert-DemoState (@($live.modelScenes.PSObject.Properties).Count -eq $active.Count) 'Unexpected number of model positions.'
    foreach ($node in $Draft.bindings.plan.instances) {
        $model = $modelKeys[$node.anchorKey]
        Assert-DemoState (($node.inService -and $active[$node.anchorKey].sceneInstanceId -eq $node.sceneInstanceId -and
            $live.modelScenes.$model -ceq $node.sceneKey) -or
            (!$node.inService -and !$active.ContainsKey($node.anchorKey) -and !$live.modelScenes.$model)) "Wrong published identity at $($node.anchorKey)."
    }
}

$summary = @(Invoke-DemoRequest $screens | Where-Object id -eq $site.screenId)
Assert-DemoState ($summary.Count -eq 1 -and $summary[0].templateKey -ceq $site.templateKey -and
    $summary[0].rootAssetId -eq $rootId) 'The 0802 demo is absent or belongs to another installation.'
$version = $summary[0].activeVersion
$draft = Invoke-DemoRequest "$bindings/draft"
$versions = @(Invoke-DemoRequest "$bindings/versions")
if ($Action -in @('Prepare','Publish','Restore')) {
    Assert-DemoState ($ExpectedVersion -eq $version -and $ExpectedDraftId -eq $draft.draftId) 'Read Inspect again before changing this screen.'
}
if ($Action -eq 'Restore') {
    Assert-DemoState ($RestoreVersion -gt 0 -and $RestoreVersion -lt $version -and $RestoreVersion -in $versions.version) 'Choose a previous version of this screen.'
    $restored = Invoke-DemoRequest "$bindings/versions/$RestoreVersion/restore-draft" POST @{draftId=$draft.draftId}
    $validation = Invoke-DemoRequest "$bindings/check" POST @{draftId=$restored.draftId}
    Assert-DemoState ($validation.canPublish -and $validation.bindingRevision) 'Restored draft has issues. Review the screen before publishing.'
    $result = Invoke-DemoRequest "$bindings/apply" POST @{draftId=$restored.draftId;bindingRevision=$validation.bindingRevision}
    Assert-DemoState ($result.version -eq $version + 1) 'Restore result not confirmed.'
    return [pscustomobject]@{restoredFrom=$RestoreVersion;version=$result.version;draftId=$restored.draftId}
}

$definition = Invoke-DemoRequest "$bindings/scene-types"
$types = Get-DemoIndex $definition.types 'sceneTypeKey'
$anchors = Get-DemoIndex $definition.anchors 'anchorKey'
# Physical model identities are deliberately absent from the reusable type endpoint.
$prefix = Join-Path $PSScriptRoot '../../templates/coal-to-olefins'
$cardText = Get-Content -LiteralPath "$prefix.json" -Raw
$cardsDigest = Get-CatalogDigest $cardText
$cardCatalog = $cardText | ConvertFrom-Json
$typeText = Get-Content -LiteralPath "$prefix.scenes.json" -Raw
$layoutText = Get-Content -LiteralPath "$prefix.positions.json" -Raw
$revision = (Get-CatalogDigest "$cardsDigest|$typeText|$layoutText").ToLowerInvariant()
Assert-DemoState ($definition.revision -ceq $revision) 'The local templates and installed screen revision differ.'
$layout = $layoutText | ConvertFrom-Json
$modelKeys = @{}
foreach ($slot in $layout.positions) { $modelKeys.Add($slot.sceneTypeKey, $slot.sceneKey) }
foreach ($slot in $layout.anchors) { $modelKeys.Add($slot.anchorKey, $slot.modelKey) }
Assert-DemoState (!(Compare-Object @($modelKeys.Keys) @($anchors.Keys) -CaseSensitive)) 'The installed model layout has changed.'
$rows = Get-DemoIndex $site.instances 'anchorKey'
$signals = Get-DemoIndex $site.measurements 'parameterKey'
$devices = @($site.instances | Where-Object { $types[$anchors[$_.anchorKey].sceneTypeKey].kind -eq 'equipment' })
$families = @($definition.types | Where-Object { $_.kind -eq 'equipment' -and $_.parameters.Count })
$keys = @($definition.types.parameters.parameterKey | Where-Object { $_ })
$classified = @($site.measurements.parameterKey) + $site.demonstrationOnly + $site.pending
Assert-DemoState ($definition.templateKey -ceq $site.templateKey -and $rows.Count -eq 22 -and $devices.Count -eq 14 -and
    $families.Count -eq 8 -and $keys.Count -eq 21 -and $signals.Count -eq 3 -and
    !(Compare-Object $keys $classified -CaseSensitive) -and !(Compare-Object @($anchors.Keys) @($rows.Keys) -CaseSensitive)) 'Site manifest does not match the installed catalog.'
foreach ($row in $site.instances) {
    $type = $types[$anchors[$row.anchorKey].sceneTypeKey]
    if ($type.kind -eq 'factory') { Assert-DemoState (!$row.parent) 'Factory must be the root.' }
    else { Assert-DemoState ($anchors[$row.parent].sceneTypeKey -cin $type.parentTypes) "Wrong parent for $($row.anchorKey)." }
}
$assets = Get-SiteAssets
$missing = @($devices | Where-Object { !$assets.ContainsKey($_.assetCode) })
$tags = Get-DemoIndex @(Invoke-DemoRequest "$equipment/opc/assets/$rootId/tags") 'id'
foreach ($signal in $site.measurements) {
    $tag = $tags[[string]$signal.tagId]
    Assert-TagIdentity $tag $signal
    $contract = @($types[$anchors[$signal.anchorKey].sceneTypeKey].parameters | Where-Object parameterKey -CEQ $signal.parameterKey)
    Assert-DemoState ($contract.Count -eq 1 -and $contract[0].unit -ceq $signal.unit) "Unconfirmed units for $($signal.parameterKey)."
}

$available = @(Invoke-DemoRequest "$catalog/templates")
$templates = @{}
foreach ($type in $families) {
    $name = Get-DemoTemplateName $type
    $found = @($available | Where-Object name -EQ $name)
    Assert-DemoState ($found.Count -le 1) "Duplicate template $name."
    if (!$found.Count) { continue }
    $template = Invoke-DemoRequest "$catalog/templates/$($found[0].id)"
    Assert-Template $template $type
    $templates[$type.sceneTypeKey] = $template
}

if ($Action -eq 'Inspect') {
    return [pscustomobject]@{
        screen=$site.screenId; version=$version; draftId=$draft.draftId; templateRevision=$definition.revision
        instances=@($draft.bindings.plan.instances | Where-Object { $_ }).Count; planned=$devices.Count
        missingAssets=$missing.Count; missingTemplates=($families.Count - $templates.Count)
        missingUnits=@($site.measurements | Where-Object { !$tags[[string]$_.tagId].engineeringUnits }).Count
        sources=$signals.Count; demonstrationOnly=$site.demonstrationOnly.Count; pending=$site.pending.Count
    }
}

if ($Action -eq 'Prepare' -and !$draft.bindings.plan) {
    # A changed draft or an unrelated mapping must never be overwritten by a replay.
    $live = Invoke-DemoRequest "$screen/runtime-config"
    $current = @($draft.bindings.scenes)
    Assert-DemoState ($current.Count -eq 1 -and $current[0].sceneKey -ceq 'R1201' -and
        $current[0].assetId -eq $rows.gasifier.existingAssetId -and $current[0].parameterTemplateId -eq 1 -and
        !$draft.bindings.hazards.Count -and !$live.instances -and $live.scenes.Count -eq 1 -and
        $live.screen.activeVersion -eq $version -and $live.scenes[0].sceneKey -ceq $current[0].sceneKey -and
        $live.scenes[0].assetId -eq $current[0].assetId -and $live.scenes[0].parameterTemplateId -eq $current[0].parameterTemplateId) 'This commissioning recipe requires the verified 0802 communication baseline.'
    if ($missing.Count) {
        $request = @($missing | ForEach-Object {
            @{ assetNodeTypeCode=$assets[$rows.gasifier.assetCode].assetNodeTypeCode; code=$_.assetCode; nameZh=$_.displayName
               scopeCode=$assets[$site.collectionAsset.code].scopeCode; isEnabled=$true }
        })
        $created = @(Invoke-DemoRequest "$equipment/assets/$rootId/children/batch" POST $request)
        Assert-DemoState ($created.Count -eq $missing.Count) 'Incomplete Equipment asset creation.'
        $assets = Get-SiteAssets
    }
    foreach ($type in $families) {
        if ($templates.ContainsKey($type.sceneTypeKey)) { continue }
        $created = Invoke-DemoRequest "$catalog/templates" POST @{
            name=Get-DemoTemplateName $type; description="early-warning/coal-to-olefins/$($type.sceneTypeKey)"
            targetAssetNodeTypeCode=$assets[$rows.gasifier.assetCode].assetNodeTypeCode; isEnabled=$true
            items=@(Get-DemoTemplateItems $type)
        }
        Assert-Template $created $type
        $templates[$type.sceneTypeKey] = $created
    }
    foreach ($signal in $site.measurements) { Set-MissingTagUnit $tags[[string]$signal.tagId] $signal }
    $expected = New-SitePlan
    $draft = Invoke-DemoRequest "$bindings/scene-plan" PUT $expected
    Write-Host "Saved draft $($draft.draftId)"
}

Assert-DemoState ($draft.bindings.plan -and $templates.Count -eq $families.Count) 'Prepare a complete site draft first.'
Assert-SitePlan $draft (New-SitePlan)
$points = @(Get-ExpectedPoints $draft)
if ($Action -eq 'Prepare') { Connect-SiteMeasurements $draft $points }
$null = Get-SiteRequirements $draft $points
$check = Invoke-DemoRequest "$bindings/check" POST @{draftId=$draft.draftId}
Assert-DemoState ($check.canPublish -and !$check.issues.Count -and $check.bindingRevision -and $check.requiredPoints -eq 3 -and
    $check.boundPoints -eq 3 -and $check.equipmentCoverage.plannedCount -eq 14 -and
    $check.equipmentCoverage.assignedCount -eq 14 -and $check.equipmentCoverage.inServiceCount -eq 2 -and
    $check.activeVersion -eq $version -and $check.draftId -eq $draft.draftId) "Publication blocked. $($check.issues.code -join ',')"
if ($Action -eq 'Publish') {
    Assert-DemoState ($ExpectedBindingRevision -ceq $check.bindingRevision) 'Review the current binding revision first.'
    $published = Invoke-DemoRequest "$bindings/apply" POST @{draftId=$draft.draftId;bindingRevision=$check.bindingRevision}
    Assert-DemoState ($published.version -in @($version,($version + 1))) 'Unexpected version.'
    $version = $published.version
    $check = Invoke-DemoRequest "$bindings/check" POST @{draftId=$draft.draftId}
    Assert-DemoState ($check.canPublish -and $check.activeVersion -eq $version) 'Recheck published revision.'
}
if ($Action -in @('Verify','Publish')) { Test-SiteRuntime $draft $points $version }
return [pscustomobject]@{
    action=$Action; version=$version; draftId=$draft.draftId; bindingRevision=$check.bindingRevision
    instances=$check.instanceCount; planned=$check.equipmentCoverage.plannedCount; inService=$check.equipmentCoverage.inServiceCount
    required=$check.requiredPoints; bound=$check.boundPoints; points=$points
}
