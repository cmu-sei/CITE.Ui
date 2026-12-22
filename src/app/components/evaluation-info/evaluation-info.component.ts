// Copyright 2022 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license, please see LICENSE.md in the
// project root for license information or contact permission@sei.cmu.edu for full terms.

import {
  Component,
  Input,
  OnDestroy,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import {
  Evaluation,
  ItemStatus,
  Move,
  Team,
} from 'src/app/generated/cite.api/model/models';
import { EvaluationDataService } from 'src/app/data/evaluation/evaluation-data.service';
import { EvaluationQuery } from 'src/app/data/evaluation/evaluation.query';
import { MoveQuery } from 'src/app/data/move/move.query';
import { TeamQuery } from 'src/app/data/team/team.query';
import { TeamMembershipDataService } from 'src/app/data/team/team-membership-data.service';
import { filter, map, Observable, of, Subject, switchMap } from 'rxjs';
import { Section } from 'src/app/components/home-app/section';
import { takeUntil } from 'rxjs';
import { UIDataService } from 'src/app/data/ui/ui-data.service';
import { UserDataService } from 'src/app/data/user/user-data.service';
import { CurrentUserQuery } from 'src/app/data/user/user.query';
import { PermissionDataService } from 'src/app/data/permission/permission-data.service';
import { SystemMessageService } from 'src/app/services/system-message/system-message.service';
import { CrucibleDialogService } from '@cmusei/crucible-common';
import { MatIconButton, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatMenuTrigger, MatMenu, MatMenuItem } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-evaluation-info',
  templateUrl: './evaluation-info.component.html',
  styleUrls: ['./evaluation-info.component.scss'],
  imports: [
    MatIconButton,
    MatIcon,
    MatButton,
    MatMenuTrigger,
    MatMenu,
    MatMenuItem,
    RouterLink,
  ],
})
export class EvaluationInfoComponent implements OnDestroy {
  private evaluationQuery = inject(EvaluationQuery);
  private moveQuery = inject(MoveQuery);
  private teamQuery = inject(TeamQuery);
  private teamMembershipDataService = inject(TeamMembershipDataService);
  private uiDataService = inject(UIDataService);
  private evaluationDataService = inject(EvaluationDataService);
  dialogService = inject(CrucibleDialogService);
  private userDataService = inject(UserDataService);
  private currentUserQuery = inject(CurrentUserQuery);
  private permissionDataService = inject(PermissionDataService);
  private systemMessageService = inject(SystemMessageService);

  readonly showAdminButton = input<boolean>(undefined);
  readonly showMoveArrows = input<boolean>(undefined);
  @Input() teamList: Team[];
  readonly myTeamId = input<string>(undefined);
  readonly evaluationList = input<Evaluation[]>(undefined);
  readonly moveList = input<Move[]>(undefined);
  readonly sortedMoveList = computed(() =>
    [...(this.moveList() ?? [])].sort((a, b) => +a.moveNumber - +b.moveNumber),
  );
  readonly scoresheetOnRight = input<boolean>(undefined);
  readonly noChanges = input<boolean>(undefined);
  @Input() selectedSection: Section;
  readonly nextDisplayedMove = output<Move>();
  readonly previousDisplayedMove = output<Move>();
  readonly nextEvaluationMove = output<number>();
  readonly changeTeam = output<string>();
  readonly changeSection = output<string>();
  selectedEvaluationId = '';
  dashboardSection = Section.dashboard;
  scoresheetSection = Section.scoresheet;
  reportSection = Section.report;
  aggregateSection = Section.aggregate;
  displayedMoveNumber = -1;
  currentMoveNumber = -1;
  selectedTeamId = '';
  basePageUrl = location.origin + '/report/';
  private unsubscribe$ = new Subject();
  loggedInUserId = '';
  evaluationShowAdvanceButton = false;

  constructor() {
    // observe the active evaluation
    (this.evaluationQuery.selectActive() as Observable<Evaluation>)
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((e) => {
        if (e) {
          this.selectedEvaluationId = e.id;
          this.currentMoveNumber = e.currentMoveNumber;
          this.evaluationShowAdvanceButton = !!e.showAdvanceButton;
        }
      });
    // observe the active move
    (this.moveQuery.selectActive() as Observable<Move>)
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((m) => {
        this.displayedMoveNumber = m ? m.moveNumber : this.displayedMoveNumber;
      });
    // observe the active team
    (this.teamQuery.selectActive() as Observable<Team>)
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((t) => {
        if (t) {
          this.selectedTeamId = t ? t.id : this.selectedTeamId;
        }
      });
    //observe the current user
    this.currentUserQuery
      .select()
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((cu) => {
        this.loggedInUserId = cu.id;
      });
    this.userDataService.setCurrentUser();
    // observe the team users to get permissions
    this.teamMembershipDataService.teamMemberships$
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((teamMemberships) => {
        const currentTeamMembership = teamMemberships.find(
          (tu) => tu.userId === this.loggedInUserId,
        );
      });
    this.selectedTeamId = this.uiDataService.getTeam(this.selectedEvaluationId);
  }

  // These are derived on read because the active move and the evaluation's current
  // move arrive in separate store updates, in either order.
  get isMinMoveNumber(): boolean {
    const moves = this.sortedMoveList();
    return (
      moves.length === 0 || +this.displayedMoveNumber === +moves[0].moveNumber
    );
  }

  // False past the current move too: after a rollback the old move can stay displayed.
  get canShowNextMove(): boolean {
    return +this.displayedMoveNumber < +this.currentMoveNumber;
  }

  get showAdvanceMoveButton(): boolean {
    return (
      this.evaluationShowAdvanceButton &&
      !!this.selectedEvaluationId &&
      this.permissionDataService.canAdvanceMove(this.selectedEvaluationId) &&
      +this.displayedMoveNumber === +this.currentMoveNumber &&
      +this.displayedMoveNumber < +this.getMaxMoveNumber()
    );
  }

  getMinMoveNumber() {
    return this.sortedMoveList().length > 0
      ? this.sortedMoveList()[0].moveNumber
      : +this.currentMoveNumber;
  }

  getMaxMoveNumber() {
    return this.sortedMoveList().length > 0
      ? this.sortedMoveList()[this.moveList().length - 1].moveNumber
      : +this.currentMoveNumber;
  }

  // Move numbers can have gaps, so this is not always the current number plus one.
  private getNextMoveNumber(): number | undefined {
    return this.sortedMoveList().find(
      (m) => +m.moveNumber > +this.currentMoveNumber,
    )?.moveNumber;
  }

  getMoveStyle() {
    return +this.displayedMoveNumber === +this.currentMoveNumber
      ? {}
      : { color: 'darkgray' };
  }

  getMoveDescription() {
    const move = this.moveList().find(
      (m) => m.moveNumber === this.displayedMoveNumber,
    );
    return move ? move.description : 'Move not found in list (description)!';
  }

  getEvaluationDescriptionById(evaluationId: string): string {
    const evaluation = this.evaluationList().find((e) => e.id === evaluationId);
    return evaluation ? evaluation.description : 'Evaluation not found';
  }

  incrementDisplayedMove() {
    const nextMoveIndex =
      this.sortedMoveList().findIndex(
        (m) => +m.moveNumber === +this.displayedMoveNumber,
      ) + 1;
    if (+nextMoveIndex <= +this.currentMoveNumber) {
      this.displayedMoveNumber =
        this.sortedMoveList()[nextMoveIndex].moveNumber;
      this.nextDisplayedMove.emit(this.sortedMoveList()[nextMoveIndex]);
    }
  }

  decrementDisplayedMove() {
    const nextMoveIndex =
      this.sortedMoveList().findIndex(
        (m) => +m.moveNumber === +this.displayedMoveNumber,
      ) - 1;
    if (nextMoveIndex >= 0) {
      this.displayedMoveNumber =
        this.sortedMoveList()[nextMoveIndex].moveNumber;
      this.previousDisplayedMove.emit(this.sortedMoveList()[nextMoveIndex]);
    }
  }

  advanceCurrentMove() {
    const evaluationId = this.selectedEvaluationId;
    const fromMoveNumber = +this.currentMoveNumber;
    const nextMoveNumber = this.getNextMoveNumber();
    if (nextMoveNumber === undefined) {
      return;
    }
    // someone else can change or delete the evaluation or its moves while the dialog is open
    const canStillAdvance = () =>
      this.showAdvanceMoveButton &&
      this.evaluationQuery.getActiveId() === evaluationId &&
      +this.currentMoveNumber === fromMoveNumber &&
      this.getNextMoveNumber() === nextMoveNumber;
    this.dialogService
      .confirm({
        title: 'Advance to the next Move?',
        message: 'Are you sure that you want to advance to the next move?',
      })
      .afterClosed()
      .pipe(
        filter((confirmed) => !!confirmed),
        // a hub message can be missed, so check against the server's copy too
        switchMap(() =>
          canStillAdvance()
            ? this.evaluationDataService
                .refreshById(evaluationId)
                .pipe(map(canStillAdvance))
            : of(false),
        ),
        takeUntil(this.unsubscribe$),
      )
      .subscribe((canAdvance) => {
        if (canAdvance) {
          this.nextEvaluationMove.emit(nextMoveNumber);
        } else {
          this.systemMessageService.displayMessage(
            'Move Not Advanced',
            'The evaluation or its moves changed while you were confirming, so nothing was advanced. Check the current move and try again.',
          );
        }
      });
  }

  setSection(section: Section) {
    if (
      this.hideScoresheet() &&
      !(section === Section.report || section === Section.aggregate)
    ) {
      section = Section.dashboard;
    }
    this.selectedSection = section;
    this.changeSection.emit(section);
  }

  getTeamShortName() {
    const myTeam = this.teamList.find((t) => t.id === this.myTeamId());
    return myTeam ? myTeam.shortName : '';
  }

  getSelectedTeamShortName() {
    const selectedTeam = this.teamList.find(
      (t) => t.id === this.selectedTeamId,
    );
    return selectedTeam ? selectedTeam.shortName : '';
  }

  setActiveTeam(teamId: string) {
    this.selectedTeamId = teamId;
    this.changeTeam.emit(teamId);
  }

  activeEvaluations(): Evaluation[] {
    return this.evaluationList().filter((e) => e.status === ItemStatus.Active);
  }

  hideScoresheet(): boolean {
    let hideIt = this.scoresheetOnRight();
    const selectedTeam = this.teamList?.find(
      (t) => t.id === this.selectedTeamId,
    );
    if (!hideIt && selectedTeam) {
      hideIt = selectedTeam.hideScoresheet;
    }
    return hideIt;
  }

  openReport() {
    window.open(this.basePageUrl + this.selectedEvaluationId);
  }

  ngOnDestroy() {
    this.unsubscribe$.next(null);
    this.unsubscribe$.complete();
  }
}
