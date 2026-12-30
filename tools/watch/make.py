#!/usr/bin/env python3
"""Makes the iPhone Shortcut "FitBurrow Watch" (unsigned). It has to be signed on a Mac before an iPhone takes it:
  python3 tools/watch/make.py out.shortcut
  shortcuts sign --mode anyone --input out.shortcut --output "FitBurrow Watch.shortcut"
What it does: it says a workout is done, together with what started it. The buttons in the app start it with the word "test", and then the server doesn't count a workout.
That needs no Health, so it also works while the iPhone is locked. Then it sends today's steps: last, because a search that finds nothing stops the Shortcut.
Learned on a real iPhone (iOS 27.2.1, 2026-12-30), so don't put these back: an If that compares Shortcut Input with a typed word loses the word and stops ("Please choose a value for each parameter");
Match Text stops to ask for its text and its pattern; exercise minutes stop with "No Samples Found" on a day without any, or without Health access.
The automation (Apple Watch Workout, Ends) is added by hand on the iPhone before the link is shared."""
import plistlib, sys, uuid
URL = 'https://dqengrfthwaatfsvstpy.supabase.co/functions/v1/live?forceFunctionRegion=ap-southeast-2'
acts = []
uid = lambda n: str(uuid.uuid5(uuid.NAMESPACE_URL, 'fitburrow-watch/' + n)).upper()
def act(kind, **p): acts.append({'WFWorkflowActionIdentifier': 'is.workflow.actions.' + kind, 'WFWorkflowActionParameters': p})
NAMES = {'Code': 'Text', 'Day': 'Formatted Date', 'Steps': 'Health Samples', 'steps sum': 'Statistics', 'steps': 'Rounded Number'} # Apple's own names
out = lambda n: {'Type': 'ActionOutput', 'OutputUUID': uid(n), 'OutputName': NAMES[n]}
whole = lambda v: {'Value': v, 'WFSerializationType': 'WFTextTokenAttachment'}
def text(s, v=None): return {'Value': {'string': s, 'attachmentsByRange': {'{0, 1}': v} if v else {}}, 'WFSerializationType': 'WFTextTokenString'}
var = lambda n: text('\ufffc', out(n))
def post(**f):
    items = [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v if isinstance(v, dict) else text(v)} for k, v in [('type', 'watch'), ('code', var('Code')), ('date', var('Day')), *f.items()]]
    act('downloadurl', WFURL=URL, ShowHeaders=False, Advanced=True, WFHTTPMethod='POST', WFHTTPBodyType='JSON', WFJSONValues={'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'})
def total(kind, field):
    act('filter.health.quantity', UUID=uid(kind), WFContentItemFilter={'WFSerializationType': 'WFContentPredicateTableTemplate', 'Value': {'WFActionParameterFilterPrefix': 1, 'WFContentPredicateBoundedDate': False, 'WFActionParameterFilterTemplates': [
        {'Property': 'Type', 'Operator': 4, 'Bounded': True, 'Removable': False, 'Values': {'Enumeration': {'Value': kind, 'WFSerializationType': 'WFStringSubstitutableState'}}},
        {'Property': 'Start Date', 'Operator': 1002, 'Bounded': True, 'Removable': True, 'Values': {'Unit': 16, 'Number': '7'}}]}})
    act('statistics', UUID=uid(field + ' sum'), WFStatisticsOperation='Sum', Input=whole(out(kind)), WFInput=whole(out(kind))) # other people's files use either name for the input, so both are given
    act('round', UUID=uid(field), WFInput=whole(out(field + ' sum')), WFRoundMode='Normal')
    post(**{field: var(field)})

act('comment', WFCommentActionText='Tells FitBurrow that a workout is done, then sends today\'s steps. Nothing else is kept.')
code_at = len(acts); act('gettext', UUID=uid('Code'), WFTextActionText='')
act('format.date', UUID=uid('Day'), WFDate=text('\ufffc', {'Type': 'CurrentDate'}), WFDateFormatStyle='Custom', WFDateFormat='yyyy-MM-dd')
post(workout='1', **{'from': text('\ufffc', {'Type': 'ExtensionInput'})}) # the server counts no workout when "from" is the word "test"
total('Steps', 'steps')
plistlib.dump({
    'WFWorkflowActions': acts, 'WFWorkflowClientVersion': '2700.0.4', 'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900', 'WFWorkflowName': 'FitBurrow Watch',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 431817727, 'WFWorkflowIconGlyphNumber': 59446}, 'WFWorkflowHasOutputFallback': False, 'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowInputContentItemClasses': ['WFStringContentItem'], 'WFWorkflowOutputContentItemClasses': [], 'WFWorkflowTypes': [], 'WFQuickActionSurfaces': [],
    'WFWorkflowImportQuestions': [{'ActionIndex': code_at, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '', 'Text': 'Paste your FitBurrow code'}],
}, open(sys.argv[1], 'wb'), fmt=plistlib.FMT_BINARY)
print(len(acts), 'actions')
