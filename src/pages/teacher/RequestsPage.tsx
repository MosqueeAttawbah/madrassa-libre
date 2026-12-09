import { MessageSquareWarning, Send, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { TopBar } from '../../components/shell/TopBar'
import { RequestStatusList } from '../../components/shared/RequestStatusList'
import { ClassChangeRequestForm } from '../../components/teacher/ClassChangeRequestForm'
import { SuggestionForm } from '../../components/teacher/SuggestionForm'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { SelectField } from '../../components/ui/Field'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../lib/i18n'
import { useAllClasses, useCreateChangeRequest, useMyRequests, useTeacherClasses } from '../../lib/hooks/teacher'

export default function RequestsPage() {
  const toast = useToast()
  const requests = useMyRequests()
  const mesClasses = useTeacherClasses()
  const classes = useAllClasses()
  const createRequest = useCreateChangeRequest()
  const [ouvert, setOuvert] = useState(false)
  const [suggestion, setSuggestion] = useState(false)
  const [classId, setClassId] = useState('')
  const classe = mesClasses.data?.find((c) => c.id === (classId || mesClasses.data?.[0]?.id))

  return (
    <>
      <TopBar title={t('requests.title')} />
      <div className="mx-auto lg:mx-0 max-w-2xl space-y-4 px-4 lg:px-8">
        <Button size="lg" block onClick={() => setOuvert(true)}><UserPlus aria-hidden size={20} />{t('requests.add')}</Button>
        <Button variant="secondary" size="lg" block onClick={() => setSuggestion(true)}><MessageSquareWarning aria-hidden size={20} />Un bug / Une amélioration à suggérer</Button>
        <Async {...requests} onRetry={() => void requests.mutate()} skeleton={<ListSkeleton rows={4} />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={Send} title={t('requests.empty')} />}>
          {(list) => <RequestStatusList requests={list} />}
        </Async>
      </div>

      <BottomSheet open={ouvert} onOpenChange={setOuvert} title={t('requests.add')}>
        <div className="space-y-4">
          {(mesClasses.data?.length ?? 0) > 1 && (
            <SelectField label={t('nav.classes')} value={classe?.id ?? ''} onChange={(e) => setClassId(e.target.value)}>
              {mesClasses.data!.map((c) => <option key={c.id} value={c.id}>{c.nom_classe}</option>)}
            </SelectField>
          )}
          {classe && (
            <ClassChangeRequestForm key={classe.id} classe={classe} autresClasses={classes.data ?? []}
              onSubmit={async (input) => { await createRequest(input); setOuvert(false); toast.show(t('requests.sent')) }} />
          )}
        </div>
      </BottomSheet>

      <BottomSheet open={suggestion} onOpenChange={setSuggestion} title="Un bug / Une amélioration à suggérer" description="Envoyé à l’administrateur de l’appli">
        <SuggestionForm onEnvoye={() => { setSuggestion(false); toast.show('Merci ! Message envoyé à l’administrateur.') }} />
      </BottomSheet>
    </>
  )
}
