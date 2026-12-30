#!/usr/bin/env python3
"""Makes the iPhone Shortcut "FitBurrow Watch" (unsigned). It has to be signed on a Mac before an iPhone takes it:
  python3 tools/watch/make.py out.shortcut
  shortcuts sign --mode anyone --input out.shortcut --output "FitBurrow Watch.shortcut"
What it does: if it was not started with the word "test" (the buttons in the app), it first says a workout is done. That needs no Health,
so it also works while the iPhone is locked. Then it sends today's steps, then today's exercise minutes, each on its own, because a search that finds nothing stops the Shortcut.
The automation (Apple Watch Workout, Ends) is added by hand on the iPhone before the link is shared."""
import plistlib, sys, uuid
URL = 'https://dqengrfthwaatfsvstpy.supabase.co/functions/v1/live?forceFunctionRegion=ap-southeast-2'
acts = []
uid = lambda n: str(uuid.uuid5(uuid.NAMESPACE_URL, 'fitburrow-watch/' + n)).upper()
def act(kind, **p): acts.append({'WFWorkflowActionIdentifier': 'is.workflow.actions.' + kind, 'WFWorkflowActionParameters': p})
out = lambda n: {'Type': 'ActionOutput', 'OutputUUID': uid(n), 'OutputName': n}
whole = lambda v: {'Value': v, 'WFSerializationType': 'WFTextTokenAttachment'}
def text(s, v=None): return {'Value': {'string': s, 'attachmentsByRange': {'{0, 1}': v} if v else {}}, 'WFSerializationType': 'WFTextTokenString'}
var = lambda n: text('\ufffc', out(n))
def post(**f):
    items = [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v if isinstance(v, dict) else text(v)} for k, v in [('type', 'watch'), ('code', var('Code')), ('date', var('Day')), *f.items()]]
    act('downloadurl', WFURL=URL, ShowHeaders=False, Advanced=True, WFHTTPMethod='POST', WFHTTPBodyType='JSON', WFJSONValues={'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'})
def total(kind, field):
    act('filter.health.quantity', UUID=uid(kind), CustomOutputName=kind, WFContentItemFilter={'WFSerializationType': 'WFContentPredicateTableTemplate', 'Value': {'WFActionParameterFilterPrefix': 1, 'WFContentPredicateBoundedDate': False, 'WFActionParameterFilterTemplates': [
        {'Property': 'Type', 'Operator': 4, 'Bounded': True, 'Removable': False, 'Values': {'Enumeration': {'Value': kind, 'WFSerializationType': 'WFStringSubstitutableState'}}},
        {'Property': 'Start Date', 'Operator': 1002, 'Bounded': True, 'Removable': True, 'Values': {'Unit': 4, 'Number': '7'}}]}})
    act('statistics', UUID=uid(field + ' sum'), CustomOutputName=field + ' sum', WFStatisticsOperation='Sum', Input=whole(out(kind)))
    act('round', UUID=uid(field), CustomOutputName=field, WFInput=whole(out(field + ' sum')))
    post(**{field: var(field)})

act('comment', WFCommentActionText='Sends today\'s steps, exercise minutes and "workout done" to FitBurrow. Nothing else.')
code_at = len(acts); act('gettext', UUID=uid('Code'), CustomOutputName='Code', WFTextActionText='')
act('format.date', UUID=uid('Day'), CustomOutputName='Day', WFDate=text('\ufffc', {'Type': 'CurrentDate'}), WFDateFormatStyle='Custom', WFDateFormat='yyyy-MM-dd')
g = uid('if')
act('conditional', GroupingIdentifier=g, WFControlFlowMode=0, WFCondition=4, WFConditionalActionString='test', WFInput={'Type': 'Variable', 'Variable': whole({'Type': 'ExtensionInput'})})
act('conditional', GroupingIdentifier=g, WFControlFlowMode=1)
post(workout='1')
act('conditional', GroupingIdentifier=g, WFControlFlowMode=2, UUID=uid('if end'))
total('Steps', 'steps')
total('Exercise Minutes', 'minutes')
plistlib.dump({
    'WFWorkflowActions': acts, 'WFWorkflowClientVersion': '2700.0.4', 'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900', 'WFWorkflowName': 'FitBurrow Watch',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 431817727, 'WFWorkflowIconGlyphNumber': 59446}, 'WFWorkflowHasOutputFallback': False, 'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowInputContentItemClasses': ['WFStringContentItem'], 'WFWorkflowOutputContentItemClasses': [], 'WFWorkflowTypes': [], 'WFQuickActionSurfaces': [],
    'WFWorkflowImportQuestions': [{'ActionIndex': code_at, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '', 'Text': 'Paste your FitBurrow code'}],
}, open(sys.argv[1], 'wb'), fmt=plistlib.FMT_BINARY)
print(len(acts), 'actions')
