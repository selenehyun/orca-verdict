# Glossary

One word per concept in each language; a catalog never uses another word for the same thing. English (`en.ts`) is the source; Korean follows `design/copy-v1.md`. How to write is in the [style guide](../../docs/styleguide.md#words). Japanese, Chinese, Spanish, French and Portuguese are machine-drafted: a native speaker should review them before release.

Severity names are not here: each review declares its own scale (`scale[].label`, written by the agent in the user's language).

| Concept | en | ko | ja | zh | es | fr | pt |
|---|---|---|---|---|---|---|---|
| View as tree | View as tree | 트리로 보기 | ツリー表示 | 以树形查看 | Ver como árbol | Afficher en arbre | Ver como árvore |
| View as list | View as list | 목록으로 보기 | リスト表示 | 以列表查看 | Ver como lista | Afficher en liste | Ver como lista |
| npmOwner | repository owner unknown | 저장소 소유자를 알 수 없음 | リポジトリの所有者が不明 | 无法确定仓库所有者 | se desconoce el propietario del repositorio | propriétaire du dépôt inconnu | proprietário do repositório desconhecido |
| npmExcluded | may be a private package, so npm wasn't asked | 비공개일 수 있는 패키지라 npm에서 찾지 않음 | 非公開の可能性があるため npm で検索していません | 此包可能是私有包，因此未向 npm 查询 | puede ser un paquete privado, así que no se consultó npm | le paquet est peut-être privé, donc npm n’a pas été interrogé | o pacote pode ser privado, por isso o npm não foi consultado |
| npmNetwork | npm unavailable | npm에 연결할 수 없음 | npm に接続できません | 无法连接 npm | no se puede conectar con npm | impossible de joindre npm | não foi possível acessar o npm |
| npmNoTypes | no usable types on npm | npm에 쓸 수 있는 타입 없음 | npm に利用できる型がありません | npm 上没有可用类型 | npm no tiene tipos utilizables | aucun type utilisable sur npm | sem tipos utilizáveis no npm |
| npmLimit | download limit reached | 다운로드 한도에 도달함 | ダウンロードの上限に達しました | 已达到下载上限 | se alcanzó el límite de descarga | limite de téléchargement atteinte | limite de download atingido |
| npmProject | required packages unclear | 필요한 패키지를 확인할 수 없음 | 必要なパッケージが不明 | 无法确定所需的包 | no se identificaron los paquetes necesarios | paquets nécessaires non identifiés | pacotes necessários não identificados |
| npmVersion | package version not found in the lockfile | 잠금 파일에서 패키지 버전을 찾지 못함 | ロックファイルにパッケージのバージョンがありません | 锁文件中找不到包版本 | no se encontró la versión del paquete en el archivo de bloqueo | version du paquet introuvable dans le fichier de verrouillage | versão do pacote não encontrada no arquivo de bloqueio |
| npmConsent | npm download consent needed | npm 다운로드 동의가 필요함 | npm ダウンロードへの同意が必要 | 需要同意从 npm 下载 | se requiere permiso para descargar de npm | accord requis pour télécharger depuis npm | é preciso autorizar downloads do npm |
| order of pull requests | Sort | 정렬 | 並べ替え | 排序 | Orden | Tri | Ordenação |
| remove a saved PR sort order | Delete order | 정렬 삭제 | 並べ替えを削除 | 删除排序 | Eliminar orden | Supprimer le tri | Excluir ordenação |
| a saved PR sort has been removed | Deleted the order “{name}”. | ‘{name}’ 정렬을 삭제했어요. | 並べ替え「{name}」を削除しました。 | 已删除排序“{name}”。 | Se eliminó el orden «{name}». | Le tri « {name} » a été supprimé. | A ordenação “{name}” foi excluída. |
| product name (never translated) | Verdict | Verdict | Verdict | Verdict | Verdict | Verdict | Verdict |
| the choice between the pictures that changed and every one | Changed / All | 변경 / 전체 | 変更あり / すべて | 有改动 / 全部 | Con cambios / Todas | Modifiées / Toutes | Com mudanças / Todas |
| saved answer attached to dragged code | Explanation | 설명 | 説明 | 解释 | explicación | explication | explicação |
| finding | finding | 지적 | 指摘 | 意见 | observación | remarque | apontamento |
| sides of a code change and its changed-behavior note | Before / After | 변경 전 / 변경 후 | 変更前 / 変更後 | 变更前 / 变更后 | Antes / Después | Avant / Après | Antes / Depois |
| sides of an image comparison, also of an HTML preview (the owner's choice; the words of VS Code's language packs) | Original / Modified | 원본 / 수정본 | オリジナル / 変更済み | 原始 / 已修改 | Original / Modificado | D’origine / Modifié | Original / Modificado |
| text written in a box and not sent yet (the owner's choice; a draft PR stays Draft / 초안) | Unsent draft | 임시 글 | 未送信の下書き | 未发送的草稿 | Borrador sin enviar | Brouillon non envoyé | Rascunho não enviado |
| changed behavior count in a file header | Changed behavior {n} | 달라진 동작 {n} | 変わった動作 {n}件 | 行为变化 {n} 项 | Cambios de comportamiento {n} | Comportement modifié {n} | Comportamento alterado {n} |
| what AI marks on a new line as a possible cause of trouble, which is no finding, and its count in a file header. One of them, where a language has a singular: `newCode.one` | Potential issues / Potential issue 1 · Potential issues {n} | 잠재적 문제 / 잠재적 문제 {n} | 潜在的な問題 / 潜在的な問題 {n}件 | 潜在问题 / 潜在问题 {n} 个 | Posibles problemas / Posible problema 1 · Posibles problemas {n} | Problèmes potentiels / Problème potentiel 1 · Problèmes potentiels {n} | Possíveis problemas / Possível problema 1 · Possíveis problemas {n} |
| decide (the act) | decide / decision | 판정 | 判断 | 判断 | decidir / decisión | décider / décision | decidir / decisão |
| undecided | Undecided | 판정 전 | 判断前 | 待判断 | Sin decidir | Non décidée | Não decidido |
| decided | Decided | 판정 완료 | 判断済み | 已判断 | Decididas | Décidées | Decididos |
| accept / dismiss | Accept / Dismiss | 수락 / 기각 | 承認 / 却下 | 接受 / 驳回 | Aceptar / Descartar | Accepter / Rejeter | Aceitar / Descartar |
| the current undo shortcut on a decision toast | {key} to undo | {key} 되돌리기 | {key} で元に戻す | 按 {key} 撤销 | {key} para deshacer | {key} pour annuler | {key} para desfazer |
| dismiss reasons | False positive / Intended / Out of scope | 오탐 / 의도된 동작 / 범위 밖 | 誤検知 / 意図した動作 / 範囲外 | 误报 / 预期行为 / 超出范围 | Falso positivo / Intencionado / Fuera de alcance | Faux positif / Voulu / Hors périmètre | Falso positivo / Intencional / Fora do escopo |
| comment (one box) | Comment | 댓글 | コメント | 评论 | Comentar / comentario | Commenter / commentaire | Comentar / comentário |
| deleting one GitHub comment | Delete this comment? | 이 댓글을 삭제할까요? | このコメントを削除しますか？ | 要删除这条评论吗？ | ¿Eliminar este comentario? | Supprimer ce commentaire ? | Excluir este comentário? |
| note (PR export) | Note | 메모 | メモ | 备注 | Nota | Note | Nota |
| hand over to the agent | hand over | 전달 | 引き渡し | 交付 | entregar | transmettre | entregar |
| waiting for the agent (badge) | Waiting for the agent | 에이전트 답변 대기 | エージェントの回答待ち | 等待智能体回答 | Esperando al agente | En attente de l'agent | Aguardando o agente |
| answer taking longer (status) | The answer is taking longer | 답변에 시간이 더 걸리고 있어요 | 回答に時間がかかっています | 回答需要更多时间 | La respuesta está tardando más | La réponse prend plus de temps | A resposta está demorando mais |
| new answer (badge) | New answer | 새 답변 | 新しい回答 | 新回答 | Respuesta nueva | Nouvelle réponse | Nova resposta |
| finish the review | Finish review | 리뷰 완료 | レビュー完了 | 完成评审 | Terminar revisión | Terminer la revue | Concluir revisão |
| seen file | Seen | 확인 | 確認済み | 已查看 | Visto | Vu | Visto |
| viewed file: marked by hand, as on GitHub. Another thing than a seen file, which a local review marks by itself when it is opened, so the two keep their own words | Viewed / Not viewed | 확인함 / 미확인 | 表示済み / 未表示 | 已查看 / 未查看 | Visto / Sin ver | Vu / Non vu | Visualizado / Não visualizado (the badge of a folded file, for its width: Visto no GitHub) |
| the editor view of changed lines; the changes themselves stay changes / 변경 내용 | diff | diff | 差分 | 差异 | diferencias | différences | comparação |
| fix by the agent | Fix commit / Fix (uncommitted) | 수정 커밋 / 수정 (커밋 전) | 修正コミット / 修正（コミット前） | 修复提交 / 修复（未提交） | Commit de corrección / Corrección (sin commit) | Commit de correction / Correction (non commitée) | Commit de correção / Correção (sem commit) |
| step | step | 단계 | ステップ | 步骤 | paso | étape | etapa |
| walkthrough | Step-by-step | 단계별 설명 | ステップ説明 | 分步讲解 | Paso a paso | Pas à pas | Passo a passo |
| ask box (question or check) | Ask | 질문 | 質問 | 提问 | Preguntar | Demander | Perguntar |
| ask about a selection (opens the ask box quoting it) | Ask about the selection | 선택한 코드로 질문하기 | 選択したコードで質問 | 就所选代码提问 | Preguntar sobre la selección | Demander sur la sélection | Perguntar sobre a seleção |
| shared type server | shared type server | 공유 타입 서버 | 共有型サーバー | 共享类型服务器 | servidor de tipos compartido | serveur de types partagé | servidor de tipos compartilhado |
| npm command to install the shared type server (never translated) | `npm install -g shared-tsserver` | same | same | same | same | same | same |
| installed package | installed package | 설치된 패키지 | インストール済みパッケージ | 已安装的包 | paquete instalado | paquet installé | pacote instalado |
| npm type downloads | npm type downloads (beta) | npm 타입 가져오기 (베타) | npm の型取得（ベータ） | 获取 npm 类型（测试版） | Descarga de tipos de npm (beta) | Téléchargement des types npm (bêta) | Download de tipos do npm (beta) |
| a code name’s type | type | 타입 | 型 | 类型 | tipo | type | tipo |
| the shown type comes from something that is missing | The real type may be different: {why}. | 실제 타입과 다를 수 있어요: {why} | 実際の型と異なる場合があります: {why} | 可能与实际类型不同：{why} | El tipo real puede ser otro: {why}. | Le type réel peut être différent : {why}. | O tipo real pode ser outro: {why}. |
| the shown answer comes from a package installed in another version | Installed packages differ from this pull request, so this result may be inaccurate. | 설치된 패키지가 이 PR과 달라 정확하지 않을 수 있어요. | インストール済みパッケージがこのPRと異なるため、結果が正確でない場合があります。 | 已安装的包与此 PR 不一致，结果可能不准确。 | Los paquetes instalados difieren de los de esta solicitud de cambios. El resultado puede ser impreciso. | Les paquets installés diffèrent de ceux de cette pull request. Le résultat peut être inexact. | Os pacotes instalados diferem dos deste pull request. O resultado pode ser impreciso. |
| check (investigate) | check | 확인 | 確認 | 核实 | comprobación | vérification | verificação |
| verdict | True / Not true / Couldn't tell | 사실 / 사실 아님 / 확인 불가 | 事実 / 事実ではない / 判定不能 | 属实 / 不属实 / 无法判断 | Cierto / No es cierto / No se pudo saber | Vrai / Faux / Impossible à dire | Verdadeiro / Falso / Não deu para saber |
| verification failed | Verification failed | 검증 실패 | 検証失敗 | 校验失败 | Verificación fallida | Vérification échouée | Falha na verificação |
| accept / dismiss all of a level | Accept all {n} / Dismiss all {n}… | {n}개 모두 수락 / {n}개 모두 기각… | {n} 件すべて承認 / {n} 件すべて却下… | 全部接受 / 全部驳回 | Aceptar las {n} / Descartar las {n}… | Accepter les {n} / Rejeter les {n}… | Aceitar os {n} / Descartar os {n}… |
| same cause | Same cause | 같은 원인 | 同じ原因 | 同一原因 | Misma causa | Même cause | Mesma causa |
| diff modes | Unified / Split | 통합 / 분할 | 統合 / 並列 | 合并 / 并排 | Unificada / Dividida | Unifiée / Côte à côte | Unificada / Lado a lado |
| file views | Code / Preview | 코드 / 미리보기 | コード / プレビュー | 代码 / 预览 | Código / Vista previa | Code / Aperçu | Código / Prévia |
| what a page of an HTML preview did not get | Not loaded: {n} / Load | 불러오지 않은 항목 {n}개 / 불러오기 | 読み込まなかった項目: {n} / 読み込む | 未加载：{n} / 加载 | Sin cargar: {n} / Cargar | Non chargés : {n} / Charger | Não carregados: {n} / Carregar |
| what a page of an HTML preview did get | Loaded: {list} | 불러온 항목: {list} | 読み込んだ項目: {list} | 已加载：{list} | Cargados: {list} | Chargés : {list} | Carregados: {list} |
| a site whose files a preview loads without asking | Load and always allow / Always allowed / Stop allowing | 불러오고 항상 허용 / 항상 허용 / 허용 취소 | 読み込んで常に許可 / 常に許可 / 許可を取り消す | 加载并始终允许 / 始终允许 / 取消允许 | Cargar y permitir siempre / Siempre permitido / Dejar de permitir | Charger et toujours autoriser / Toujours autorisé / Ne plus autoriser | Carregar e sempre permitir / Sempre permitido / Deixar de permitir |
| all that waits, and what cannot load | Load all / Can’t be loaded: {n} | 모두 불러오기 / 불러올 수 없는 항목 {n}개 | すべて読み込む / 読み込めない項目: {n} | 全部加载 / 无法加载：{n} | Cargar todo / No se pueden cargar: {n} | Tout charger / Impossibles à charger : {n} | Carregar tudo / Não é possível carregar: {n} |
| the page's list of module names and addresses | import map | import map | インポートマップ | 导入映射 | mapa de importación | carte d’importation | mapa de importação |
| the gear menu in the header | View settings | 보기 설정 | 表示設定 | 视图设置 | Ajustes de vista | Paramètres d'affichage | Configurações de visualização |
| the window of the diff's look | Editor settings | 에디터 설정 | エディター設定 | 编辑器设置 | Ajustes del editor | Paramètres de l’éditeur | Configurações do editor |
| changes of form only: how they show | Formatting changes: As is / Fold / Hide | 서식 변경: 그대로 / 접기 / 숨기기 | 書式の変更：そのまま / 折りたたむ / 隠す | 格式更改：原样 / 折叠 / 隐藏 | Cambios de formato: Tal cual / Plegar / Ocultar | Mise en forme : Telle quelle / Replier / Masquer | Mudanças de formatação: Como estão / Recolher / Ocultar |
| code that only moved: how it shows | Moved code: As is / Fold / Hide | 옮긴 코드: 그대로 / 접기 / 숨기기 | 移動したコード：そのまま / 折りたたむ / 隠す | 移动的代码：原样 / 折叠 / 隐藏 | Código movido: Tal cual / Plegar / Ocultar | Code déplacé : Tel quel / Replier / Masquer | Código movido: Como está / Recolher / Ocultar |
| focus view | Focus view | 집중 보기 | 集中表示 | 专注视图 | Vista de enfoque | Vue concentrée | Visão em foco |
| moved code, at each end | Moved to {place} / Moved from {place} | 이동한 위치: {place} / 원래 위치: {place} | 移動先: {place} / 移動元: {place} | 移至 {place} / 移自 {place} | Movido a {place} / Movido desde {place} | Déplacé vers {place} / Déplacé depuis {place} | Movido para {place} / Movido de {place} |
| what changed in moved code on the way | {n} removed / {n} added / {n} edited / Unchanged | {n}줄 삭제됨 / {n}줄 추가됨 / {n}줄 수정됨 / 변경 없음 | {n} 行削除 / {n} 行追加 / {n} 行変更 / 変更なし | 删除 {n} 行 / 新增 {n} 行 / 修改 {n} 行 / 无变化 | Eliminadas: {n} / Añadidas: {n} / Editadas: {n} / Sin cambios | Supprimées : {n} / Ajoutées : {n} / Modifiées : {n} / Inchangé | Removidas: {n} / Adicionadas: {n} / Editadas: {n} / Sem alterações |
| highlight the changes in either picture | Highlight | 강조 | 強調 | 突出显示 | Resaltar | Surligner | Destacar |
| where a changed export is used outside the pull request | Used in {n} places outside this PR | 이 PR 밖 {n}곳에서 사용 | この PR の外の {n}か所で使用 | 在此 PR 之外有 {n} 处使用 | Se usa en {n} lugares fuera de este PR | Utilisé à {n} endroits hors de cette PR | Usado em {n} lugares fora deste PR |
| where a package with another version is imported outside the pull request | Imported in {n} places outside this PR | 이 PR 밖 {n}곳에서 import | この PR の外の {n}か所で import | 在此 PR 之外有 {n} 处 import | Se importa en {n} lugares fuera de este PR | Importé à {n} endroits hors de cette PR | Importado em {n} lugares fora deste PR |
| cursor guide level | Off / Minimal / Normal / Detailed | 끔 / 최소 / 보통 / 자세히 | オフ / 最小 / 標準 / 詳しく | 关闭 / 最少 / 标准 / 详细 | Apagada / Mínima / Normal / Detallada | Désactivé / Minimal / Normal / Détaillé | Desligado / Mínimo / Normal / Detalhado |
| what became of a cue (usage record) | Shown / Used / Closed / Ignored | 표시 / 사용 / 닫기 / 무시 | 表示 / 利用 / 閉じる / 無視 | 显示 / 使用 / 关闭 / 忽略 | Mostradas / Usadas / Cerradas / Ignoradas | Affichées / Utilisées / Fermées / Ignorées | Exibidas / Usadas / Fechadas / Ignoradas |
| usage record of the cursor | Usage record | 사용 기록 | 使用記録 | 使用记录 | Registro de uso | Relevé d'utilisation | Registro de uso |
| the window with the cursor's switches | Cursor features | 커서 기능 | カーソルの機能 | 光标功能 | Funciones del cursor | Fonctions du curseur | Recursos do cursor |
| evidence (a finding's lines; the cursor's words never name a file or line number, the header and gutter show both) | evidence | 근거 | 根拠 | 依据 | evidencia | lignes concernées | evidência |
| tutorial | Guide | 사용법 | 使い方 | 使用说明 | Guía | Guide | Guia |
| replay the introductory guide | First look | 처음 둘러보기 | 最初の案内 | 初次浏览 | Primer vistazo | Premier aperçu | Primeiro olhar |
| guide for the review order map | Review order map | 리뷰 순서 지도 | レビュー順序マップ | 审阅顺序关系图 | Mapa del orden de revisión | Carte de l’ordre de revue | Mapa da ordem de revisão |
| guide for pending comments | Pending comments | 보류 중 댓글 | 保留中のコメント | 待提交评论 | Comentarios pendientes | Commentaires en attente | Comentários pendentes |
| guide for moved code | Moved code | 옮긴 코드 | 移動したコード | 移动的代码 | Código movido | Code déplacé | Código movido |
| guide for skipped lines | Skipped lines | 건너뛴 줄 | 省略された行 | 省略的行 | Líneas omitidas | Lignes omises | Linhas omitidas |
| guide has no target in this review | Not in this review | 이 리뷰에 없음 | このレビューにはありません | 此评审中没有 | No está en esta revisión | Absent de cette revue | Não está nesta revisão |
| definition guide has no verified name yet | No definition found yet | 정의를 확인한 이름 없음 | 確認した定義はまだありません | 尚未找到定义 | Aún no se encontró ninguna | Aucune définition trouvée | Nenhuma encontrada ainda |
| agent | Agent | 에이전트 | エージェント | 智能体 | Agente | Agent | Agente |
| usage limit | usage limit | 사용 한도 | 利用上限 | 使用上限 | límite de uso | limite d’utilisation | limite de uso |
| estimated cost | Est. cost | 예상 비용 | 推定費用 | 预估费用 | Costo est. | Coût est. | Custo est. |
| action sections | To fix / Needs a decision / For reference / Might happen | 수정할 지적 / 판정할 지적 / 참고 / 발생 가능성이 있는 지적 | 直すべきもの / 判断が必要なもの / 参考 / 可能性だけの指摘 | 需要修复 / 需要决定 / 参考 / 仅为可能 | Por corregir / Requiere una decisión / Para tener en cuenta / Solo posible | À corriger / Décision nécessaire / Pour information / Seulement possible | A corrigir / Precisa de decisão / Para referência / Apenas possível |
| a line whose end is past the visible edge of its pane and can be seen by scrolling sideways | Overflowing line | 넘친 줄 | はみ出した行 | 溢出的行 | Línea desbordada | Ligne débordante | Linha que transborda |
| unchanged lines the diff skips, and closing them again | skipped lines / Fold | 건너뛴 줄 / 접기 | 省略された行 / 折りたたむ | 省略的行 / 折叠 | líneas omitidas / Plegar | lignes omises / Replier | linhas omitidas / Recolher |
| pre-existing (outside the change) | Seen outside the change | 변경 범위 밖 지적 | 変更範囲外で見たもの | 变更范围外看到的 | Visto fuera del cambio | Vu hors du changement | Visto fora da mudança |
| card parts | Background / What happens / Result / To fix | 배경 / 발생 상황 / 결과 / 수정 방법 | 背景 / 何が起きるか / 結果 / 直すには | 背景 / 发生什么 / 结果 / 如何修复 | Contexto / Qué pasa / Resultado / Para corregirlo | Contexte / Ce qui se passe / Conséquence / Pour corriger | Contexto / O que acontece / Resultado / Para corrigir |
| basis kinds | Rule / Requirement / Scenario | 규칙 / 요구사항 / 시나리오 | ルール / 要件 / シナリオ | 规则 / 需求 / 场景 | Regla / Requisito / Escenario | Règle / Exigence / Scénario | Regra / Requisito / Cenário |
| plausible (not verified) | Unverified | 미검증 | 未検証 | 未核实 | Sin verificar | Non vérifiée | Não verificado |
| decide again (ledger) | Decide again | 다시 판정 | 判断し直す | 重新决定 | Decidir de nuevo | Décider à nouveau | Decidir de novo |
| pick an option | Pick one | 하나를 고르세요 | 一つ選んでください | 请选择一项 | Elige una | Choisissez-en une | Escolha uma |
| unexplained fix hunk | Not explained | 설명 없는 변경 | 説明のない変更 | 没有说明的改动 | Sin explicar | Non expliquée | Sem explicação |
| review header | What this change does / Verdict / Not checked | 변경 내용 요약 / 판정 / 확인하지 못한 항목 | この変更がすること / 判定 / 確認できなかったこと | 此变更做了什么 / 结论 / 未能核实 | Qué hace este cambio / Veredicto / Sin comprobar | Ce que fait ce changement / Verdict / Non vérifié | O que esta mudança faz / Veredito / Não verificado |
| GitHub review thread | GitHub thread | GitHub 스레드 | GitHub スレッド | GitHub 讨论 | hilo de GitHub | fil GitHub | thread do GitHub |
| the PR's comments, review summaries and threads (GitHub's Conversation) | Conversation | 대화 | 会話 | 对话 | Conversación | Conversation | Conversa |
| the title of a fold in Markdown that has none | Details | 세부정보 | 詳細 | 详情 | Detalles | Détails | Detalhes |
| pending review (comments only you see until submitted) | Pending | 보류 중 | 保留中 | 待提交 | Pendiente | En attente | Pendente |
| jump from a name to its declaration | Go to definition | 정의로 이동 | 定義に移動 | 转到定义 | Ir a la definición | Accéder à la définition | Ir para a definição |
| submit a GitHub review | Submit review | 리뷰 제출 | レビューを送信 | 提交评审 | Enviar revisión | Envoyer la revue | Enviar revisão |
| resolve / unresolve a thread | Resolve / Reopen | 해결 / 해결 취소 | 解決 / 解決を取り消す | 解决 / 取消解决 | Resolver / Reabrir | Résoudre / Rouvrir | Resolver / Reabrir |
| outdated thread (its line is gone) | Outdated | 이전 코드 | 古いコード | 已过时 | Desactualizados | Obsolètes | Desatualizadas |
| GitHub Viewed (the "viewed file" check when a PR is linked) / changed since | Viewed / Changed since | 확인함 / 확인 후 변경됨 | 表示済み / 表示後に変更あり | 已查看 / 查看后有改动 | Visto / Cambió tras verlo | Vu / Modifié depuis | Visualizado / Mudou desde então |
| all changed file sections | Expand all files / Collapse all files | 모든 파일 펼치기 / 모든 파일 접기 | すべてのファイルを展開 / すべてのファイルを折りたたむ | 展开所有文件 / 折叠所有文件 | Expandir todos los archivos / Plegar todos los archivos | Déplier tous les fichiers / Replier tous les fichiers | Expandir todos os arquivos / Recolher todos os arquivos |
| why a file section is folded | Automatically folded / Viewed on GitHub / Folded by you | 자동으로 접힘 / GitHub에서 확인함 / 직접 접음 | 自動で折りたたみ / GitHub で表示済み / 手動で折りたたみ | 自动折叠 / 已在 GitHub 查看 / 手动折叠 | Plegado automático / Visto en GitHub / Plegado manual | Replié automatiquement / Vu sur GitHub / Replié manuellement | Recolhido automaticamente / Visto no GitHub / Recolhido manualmente |
| open the tab listing changed files | Open the Files tab | 파일 탭 열기 | ファイルタブを開く | 打开“文件”选项卡 | Abrir la pestaña Archivos | Ouvrir l’onglet Fichiers | Abrir a aba Arquivos |
| agent session (the one questions go to) | Open agent | 에이전트 열기 | エージェントを開く | 打开智能体 | Abrir agente | Ouvrir l'agent | Abrir agente |
| an agent that asks for the person in its terminal | needs you | 확인 필요 | 要対応 | 需要你 | te necesita | a besoin de vous | precisa de você |
| open the terminal of the agent that has a question | View in session | 세션에서 보기 | セッションで見る | 在会话中查看 | Ver en la sesión | Voir dans la session | Ver na sessão |
| closed PR group | Closed PRs | 닫힌 PR | 閉じたPR | 已关闭的 PR | PR cerradas | PR fermées | PRs fechadas |
| merged PR state | Merged | 병합됨 | マージ済み | 已合并 | Fusionada | Fusionnée | Mesclada |
| closed PR state | Closed | 닫힘 | クローズ済み | 已关闭 | Cerrada | Fermée | Fechada |
| closed without merging filter | Closed without merging | 병합 없이 닫힌 PR | マージせずに閉じたPR | 已关闭但未合并 | Cerrada sin fusionar | Fermée sans fusion | Fechada sem mesclar |
| more search results by PR state | Load more open PRs / Load more closed PRs | 열린 PR 더 보기 / 닫힌 PR 더 보기 | 開いているPRをさらに表示 / 閉じたPRをさらに表示 | 加载更多开放的 PR / 加载更多已关闭的 PR | Cargar más PR abiertas / Cargar más PR cerradas | Charger plus de PR ouvertes / Charger plus de PR fermées | Carregar mais PRs abertas / Carregar mais PRs fechadas |
| search page navigation by PR state | Previous open PRs / Next open PRs / Previous closed PRs / Next closed PRs | 이전 열린 PR / 다음 열린 PR / 이전 닫힌 PR / 다음 닫힌 PR | 前の開いているPR / 次の開いているPR / 前の閉じたPR / 次の閉じたPR | 上页开放的 PR / 下页开放的 PR / 上页已关闭的 PR / 下页已关闭的 PR | PR abiertas anteriores / PR abiertas siguientes / PR cerradas anteriores / PR cerradas siguientes | PR ouvertes précédentes / PR ouvertes suivantes / PR fermées précédentes / PR fermées suivantes | PRs abertas anteriores / Próximas PRs abertas / PRs fechadas anteriores / Próximas PRs fechadas |
| pull request above the current one in a stack merge | Not included in this merge | 이번 병합에 포함되지 않아요. | 今回のマージには含まれません。 | 不包含在本次合并中 | No se incluye en esta fusión | Cette fusion ne l’inclut pas | Não faz parte desta mesclagem |
| a link could not open in the default browser | Couldn’t open the link in the browser. | 브라우저에서 링크를 열지 못했어요. | ブラウザでリンクを開けませんでした。 | 无法在浏览器中打开链接。 | No se pudo abrir el enlace en el navegador. | Impossible d’ouvrir le lien dans le navigateur. | Não foi possível abrir o link no navegador. |
| a PR could not open in the default browser | Couldn’t open the PR in the browser. | 브라우저에서 PR을 열지 못했어요. | ブラウザで PR を開けませんでした。 | 无法在浏览器中打开 PR。 | No se pudo abrir la PR en el navegador. | Impossible d’ouvrir la PR dans le navigateur. | Não foi possível abrir o PR no navegador. |
| pull requests ordered by their target branches | Pull requests in the stack | 스택의 PR | スタック内の PR | 堆栈中的拉取请求 | PR de la pila | PR de la pile | PRs da pilha |
| merge the current PR and its lower layers | Merge {n} pull requests | PR {n}개 병합 | PR {n} 件をマージ | 合并 {n} 个拉取请求 | Fusionar {n} PR | Fusionner {n} PR | Mesclar {n} PRs |
| preview and create a pull request stack | Preview stack / Create stack | 스택 미리보기 / 스택 만들기 | スタックをプレビュー / スタックを作成 | 预览堆栈 / 创建堆栈 | Vista previa de la pila / Crear pila | Aperçu de la pile / Créer la pile | Visualizar pilha / Criar pilha |
| the branch the entire stack targets | base branch | 대상 브랜치 | ベースブランチ | 基分支 | rama base | branche de base | branch base |
| tooltip for applying a file view to all files | {view} (Shift: apply to all files) | {view} (Shift: 모든 파일에 적용) | {view}（Shift：すべてのファイルに適用） | {view}（Shift：应用到所有文件） | {view} (Shift: aplicar a todos los archivos) | {view} (Maj : appliquer à tous les fichiers) | {view} (Shift: aplicar a todos os arquivos) |
| default view for Markdown and HTML | Markdown / HTML default view / Last chosen | Markdown / HTML 기본 보기 / 마지막으로 고른 상태 | Markdown / HTML の既定の表示 / 最後に選んだ表示 | Markdown / HTML 默认视图 / 上次选择 | Vista predeterminada de Markdown / HTML / Última opción | Vue par défaut de Markdown / HTML / Dernier choix | Visualização padrão de Markdown / HTML / Última escolha |

Register: ko 해요체; ja です/ます; zh neutral written Mandarin; es tú; fr vous; pt você (Brazil).

| Concept | en | ko | ja | zh | es | fr | pt |
|---|---|---|---|---|---|---|---|
| open the review-order map | Expand map | 지도 펼치기 | マップを開く | 展开关系图 | Expandir mapa | Déplier la carte | Expandir mapa |
| advance the first guide | Next | 다음 | 次へ | 下一步 | Siguiente | Suivant | Próximo |
| dismiss a feature guide | Close | 닫기 | 閉じる | 关闭 | Cerrar | Fermer | Fechar |

## Replaced words

`scripts/terms-policy.mjs`, part of `scripts/check-ci.sh`, fails when a word under Not comes back in a Korean or English text or in a title, description or choice of `orca-plugin.json`. A Korean word counts anywhere in a text, an English one from its start. When a word is replaced, add its row in the same PR. A text that rightly has the word gets its key under Still right, with the reason.

| Language | Use | Not | Only in | Still right |
|---|---|---|---|---|
| ko | 이미지 | `그림` | | |
| ko | 이미지 | `화면` | `screens.*`, `make.*` | elsewhere 화면 is what is on the screen |
| ko | 저장소 | `레포` | | |
| ko | 고정, 고정 해제 | `꺼내 두`, `꺼내 뒀`, `치우기`, `치웠` | `prs.*` | |
| ko | 판정 | `판단` | | `cue.unsure`: what a person finds hard, not the decision itself |
| ko | 줄 히스토리, 히스토리 | `이력` | | |
| ko | 표시해요 | `보여줘`, `보여 줘`, `보여줄`, `보여 줄`, `보여 드려` | | |
| ko | 질문하세요 | `물어보세요` | | |
| ko | 생성 | `엶` | | |
| ko | 다시 시도하세요, 다시 질문하세요 | `다시 시도해 주세요`, `다시 질문해 주세요` | | |
| ko | 수정 | `고치기`, `고쳤어요` | | |
| ko | 삭제 | `없애기` | | |
| ko | 드래그해서 | `끌어서` | | |
| ko | 지적 카드 | `지적 박스` | | |
| ko | 사용처 | `사용하는 코드` | | |
| ko | 강조해요 | `칠하`, `칠해`, `마킹` | | |
| ko | 커서 기능 | `커서 상세` | | |
| ko | 설치된 버전, 또는 설정 숨김 | `프로토콜`, `플랫폼` | `symbols.server.*` | |
| ko | 사용 | `따라감` | | |
| ko | 무시 | `지나침` | | |
| ko | 병합됨, 병합 | `머지` | `prs.*` | elsewhere 나머지 has it too |
| ko | diff | `변경 내용` | `error.diff`, `error.diffMoved`, `aria.changes`, `gap.noComment`, `diff.loading`, `walk.back`, `statusbar.noneFolder`, `cursor.basisHead`, `gh.err.localAhead`, `file.note.missing`, `file.note.rebuilt`, `file.note.rebuiltTitle`, `gh.headMoved`, `gh.headDiffers`, `gh.refreshed`, `gh.refreshedSame`, `gh.refreshRaced`, `gh.diffMoved`, `gh.refreshedApart`, `gh.refreshedBig`, `gh.notInDiff` | elsewhere 변경 내용 can mean the changes themselves |
| ko | 임시 글 | `작성한 글`, `쓰던 글`, `보내지 않은 글` | | |
| ko | 임시 글 | `초안` | `draft.*`, `box.*`, `gh.away`, `gh.lostText`, `gh.replyKept`, `gh.err.*`, `skills.*` | elsewhere 초안 is a draft PR |
| ko | 원본, 수정본 | `이전`, `이후`, `전후`, `변경 전`, `변경 후` | `screens.before`, `screens.after`, `screens.highlight.*`, `screens.added`, `screens.deleted`, `screens.split`, `screens.title`, `make.button`, `make.title` | the button to the image before keeps 이전 이미지 |
| en | image | `picture` | | |
| en | Unsent draft | `unsent text`, `your text`, `what you wrote` | | |
| en | Original, Modified | `before`, `after` | `screens.*`, `make.button`, `make.title`, `screenPictures title` | |
| en | Images | `Screens` | `screens.*`, `make.*` | |
| en | explanation, Explanations | `explains`, `# explain`, `an explain`, `the explain` | | the button and the verb stay Explain; `explainModel description`: the verb, the model explains a finding |
| en | Line history | `Code history` | | |
| en | Suggested change | `Exact edit` | | |
| en | color | `colour` | | |
| en | labeled | `labelled` | | |
| en | Cursor features | `Cursor details` | | |
| en | Used | `Followed` | `cursorSet.*` | |
| en | Ignored | `Passed by` | `cursorSet.*` | |
| en | diff | `changes` | `error.diff`, `diff.loading`, `aria.changes`, `walk.back` | elsewhere the changes themselves |


### Opening a review in another workspace

Use the workspace’s display name in the notice. Workspace is 워크스페이스 in Korean.
