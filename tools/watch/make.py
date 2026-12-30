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
NAMES = {'Code': 'Text', 'Day': 'Formatted Date', 'Started': 'Text', 'Is test': 'Matches', 'Steps': 'Health Samples', 'Exercise Minutes': 'Health Samples', 'steps sum': 'Statistics', 'minutes sum': 'Statistics', 'steps': 'Rounded Number', 'minutes': 'Rounded Number'} # Apple's own names
out = lambda n: {'Type': 'ActionOutput', 'OutputUUID': uid(n), 'OutputName': NAMES[n]}
whole = lambda v: {'Value': v, 'WFSerializationType': 'WFTextTokenAttachment'}
def text(s, v=None, at=0): return {'Value': {'string': s, 'attachmentsByRange': {f'{{{at}, 1}}': v} if v else {}}, 'WFSerializationType': 'WFTextTokenString'}
var = lambda n: text('\ufffc', out(n))
def post(_url=URL, **f):
    items = [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v if isinstance(v, dict) else text(v)} for k, v in [('type', 'watch'), ('code', var('Code')), ('date', var('Day')), *f.items()]]
    act('downloadurl', WFURL=_url, ShowHeaders=False, Advanced=True, WFHTTPMethod='POST', WFHTTPBodyType='JSON', WFJSONValues={'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'})
def total(kind, field):
    act('filter.health.quantity', UUID=uid(kind), WFContentItemFilter={'WFSerializationType': 'WFContentPredicateTableTemplate', 'Value': {'WFActionParameterFilterPrefix': 1, 'WFContentPredicateBoundedDate': False, 'WFActionParameterFilterTemplates': [
        {'Property': 'Type', 'Operator': 4, 'Bounded': True, 'Removable': False, 'Values': {'Enumeration': {'Value': kind, 'WFSerializationType': 'WFStringSubstitutableState'}}},
        {'Property': 'Start Date', 'Operator': 1002, 'Bounded': True, 'Removable': True, 'Values': {'Unit': 16, 'Number': '7'}}]}})
    act('statistics', UUID=uid(field + ' sum'), WFStatisticsOperation='Sum', Input=whole(out(kind)), WFInput=whole(out(kind))) # other people's files use either name for the input, so both are given
    act('round', UUID=uid(field), WFInput=whole(out(field + ' sum')), WFRoundMode='Normal')
    post(**{field: var(field)})

CHECK = '--check' in sys.argv # a version that only finds out what an iPhone does with the Shortcut Input. Never counts a workout; the answers are in the server's request log (probe=...)
act('comment', WFCommentActionText='Sends today\'s steps, exercise minutes and "workout done" to FitBurrow. Nothing else.')
code_at = len(acts); act('gettext', UUID=uid('Code'), WFTextActionText='')
act('format.date', UUID=uid('Day'), WFDate=text('\ufffc', {'Type': 'CurrentDate'}), WFDateFormatStyle='Custom', WFDateFormat='yyyy-MM-dd')
def started(test=None, workout=None):
    # iOS empties a typed "is ..." value when it can't tell that the input is text, and stops with "Please choose a value for each parameter". So the word is looked for
    # with Match Text, in a text that is never empty, and the If only asks "has any value".
    g = uid('if')
    act('gettext', UUID=uid('Started'), WFTextActionText=text('from:\ufffc', {'Type': 'ExtensionInput'}, 5))
    act('text.match', UUID=uid('Is test'), WFMatchTextPattern='from:test', WFMatchTextCaseSensitive=False, text=text('\ufffc\n', out('Started')))
    act('conditional', GroupingIdentifier=g, WFControlFlowMode=0, WFCondition=100, WFInput={'Type': 'Variable', 'Variable': whole(out('Is test'))})
    if test: test()
    act('conditional', GroupingIdentifier=g, WFControlFlowMode=1)
    workout()
    act('conditional', GroupingIdentifier=g, WFControlFlowMode=2, UUID=uid('if end'))
if not CHECK: started(workout=lambda: post(workout='1'))
total('Steps', 'steps')
total('Exercise Minutes', 'minutes')
if CHECK:
    post(URL + '&probe=numbers-done')
    act('downloadurl', WFURL=text(URL + '&probe=input-\ufffc', {'Type': 'ExtensionInput'}, len(URL + '&probe=input-')), ShowHeaders=False)
    started(test=lambda: post(URL + '&probe=match-test'), workout=lambda: post(URL + '&probe=match-other'))
plistlib.dump({
    'WFWorkflowActions': acts, 'WFWorkflowClientVersion': '2700.0.4', 'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900', 'WFWorkflowName': 'FitBurrow Watch',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 431817727, 'WFWorkflowIconGlyphNumber': 59446}, 'WFWorkflowHasOutputFallback': False, 'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowInputContentItemClasses': ['WFStringContentItem'], 'WFWorkflowOutputContentItemClasses': [], 'WFWorkflowTypes': [], 'WFQuickActionSurfaces': [],
    'WFWorkflowImportQuestions': [{'ActionIndex': code_at, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '', 'Text': 'Paste your FitBurrow code'}],
}, open(sys.argv[1], 'wb'), fmt=plistlib.FMT_BINARY)
print(len(acts), 'actions')
