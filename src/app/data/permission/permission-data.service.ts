// Copyright 2025 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the scoringModel root for license information.

import { Injectable, Injector, inject } from '@angular/core';
import { defer, forkJoin, Observable, of } from 'rxjs';
import { catchError, map, tap, take } from 'rxjs/operators';
import {
  EvaluationPermission,
  EvaluationPermissionClaim,
  EvaluationPermissionsService,
  ScoringModelPermission,
  ScoringModelPermissionClaim,
  ScoringModelPermissionsService,
  SystemPermission,
  SystemPermissionsService,
  TeamPermission,
  TeamPermissionClaim,
  TeamPermissionsService,
} from 'src/app/generated/cite.api';
import { SystemMessageService } from 'src/app/services/system-message/system-message.service';

@Injectable({
  providedIn: 'root',
})
export class PermissionDataService {
  private permissionsService = inject(SystemPermissionsService);
  private evaluationPermissionsService = inject(EvaluationPermissionsService);
  private scoringModelPermissionsService = inject(
    ScoringModelPermissionsService,
  );
  private teamPermissionService = inject(TeamPermissionsService);

  private injector = inject(Injector);

  private requestCount = 0;
  private storedRequest: Record<string, number> = {};

  private _permissions: SystemPermission[] = [];
  get permissions(): SystemPermission[] {
    return this._permissions;
  }

  private _evaluationPermissions: EvaluationPermissionClaim[] = [];
  get evaluationPermissions(): EvaluationPermissionClaim[] {
    return this._evaluationPermissions;
  }

  private _scoringModelPermissions: ScoringModelPermissionClaim[] = [];
  get scoringModelPermissions(): ScoringModelPermissionClaim[] {
    return this._scoringModelPermissions;
  }

  private _teamPermissions: TeamPermissionClaim[] = [];
  get TeamPermissions(): TeamPermissionClaim[] {
    return this._teamPermissions;
  }

  load(): Observable<SystemPermission[]> {
    return this.permissionsService.getMySystemPermissions().pipe(
      take(1),
      tap((x) => (this._permissions = x)),
    );
  }

  hasPermission(permission: SystemPermission) {
    return this._permissions.includes(permission);
  }

  canViewAdministration() {
    const adminPermissions: SystemPermission[] = [
      SystemPermission.ViewEvaluations,
      SystemPermission.EditEvaluations,
      SystemPermission.ManageEvaluations,
      SystemPermission.CreateEvaluations,
      SystemPermission.ExecuteEvaluations,
      SystemPermission.ViewScoringModels,
      SystemPermission.EditScoringModels,
      SystemPermission.ManageScoringModels,
      SystemPermission.CreateScoringModels,
      SystemPermission.ViewUsers,
      SystemPermission.ManageUsers,
      SystemPermission.ViewRoles,
      SystemPermission.ManageRoles,
      SystemPermission.ViewGroups,
      SystemPermission.ManageGroups,
      SystemPermission.ViewTeamTypes,
      SystemPermission.ManageTeamTypes,
    ];

    return this._permissions.some((perm) => adminPermissions.includes(perm));
  }

  loadEvaluationPermissions(): Observable<EvaluationPermissionClaim[]> {
    return this.keepLatest(
      'evaluation',
      () => this.evaluationPermissionsService.getMyEvaluationPermissions(),
      (x) => (this._evaluationPermissions = x),
    );
  }

  loadScoringModelPermissions(): Observable<ScoringModelPermissionClaim[]> {
    return this.keepLatest(
      'scoringModel',
      () => this.scoringModelPermissionsService.getMyScoringModelPermissions(),
      (x) => (this._scoringModelPermissions = x),
    );
  }

  /**
   * Waits for the given permission loads, then emits the item. Creating an item
   * gives its creator permissions on it, so the item's buttons need these before
   * it is shown. A failed load is reported, but doesn't hold back the item
   * or the other loads.
   */
  emitAfterLoading<T>(item: T, ...loads: Observable<unknown>[]): Observable<T> {
    return forkJoin(
      loads.map((load) =>
        load.pipe(
          catchError((error) => {
            console.error(error);
            this.injector
              .get(SystemMessageService)
              .displayMessage(
                'Some Details Not Loaded',
                (item ? 'Your change was saved, but some' : 'Some') +
                  ' of your permissions or details could not be loaded, so some buttons may be disabled. Reload the page to try again.',
              );
            return of(undefined);
          }),
        ),
      ),
    ).pipe(map(() => item));
  }

  /**
   * Stores a response unless a later request's response is already stored, so a
   * slow request from before a change can't bring back the old permissions.
   */
  private keepLatest<T>(
    key: string,
    request: () => Observable<T>,
    store: (value: T) => void,
  ): Observable<T> {
    return defer(() => {
      const order = ++this.requestCount;
      return request().pipe(
        take(1),
        tap((value) => {
          if (order > (this.storedRequest[key] ?? 0)) {
            this.storedRequest[key] = order;
            store(value);
          }
        }),
      );
    });
  }

  loadTeamPermissions(): Observable<TeamPermissionClaim[]> {
    return this.teamPermissionService.getMyTeamPermissions().pipe(
      take(1),
      tap((x) => (this._teamPermissions = x)),
    );
  }

  hasTeamPermission(teamId: string, permission: TeamPermission) {
    return this._teamPermissions.some(
      (claim) =>
        claim.teamId === teamId &&
        claim.permissions.some((p) => p === permission),
    );
  }

  canCreateEvaluations(): boolean {
    return this.canEvaluation(SystemPermission.CreateEvaluations, '', null);
  }

  canEditEvaluation(evaluationId: string): boolean {
    return (
      this.canEvaluation(
        SystemPermission.EditEvaluations,
        evaluationId,
        EvaluationPermission.EditEvaluation,
      ) ||
      this.canEvaluation(
        SystemPermission.ManageEvaluations,
        evaluationId,
        EvaluationPermission.ManageEvaluation,
      )
    );
  }

  canManageEvaluation(evaluationId: string): boolean {
    return this.canEvaluation(
      SystemPermission.ManageEvaluations,
      evaluationId,
      EvaluationPermission.ManageEvaluation,
    );
  }

  canAdvanceMove(evaluationId: string): boolean {
    return (
      this.canEvaluation(
        SystemPermission.ManageEvaluations,
        evaluationId,
        EvaluationPermission.ManageEvaluation,
      ) ||
      this.canEvaluation(
        SystemPermission.ExecuteEvaluations,
        evaluationId,
        EvaluationPermission.ExecuteEvaluation,
      )
    );
  }

  canCreateScoringModels(): boolean {
    return this.canScoringModel(SystemPermission.CreateScoringModels, '', null);
  }

  canEditScoringModel(scoringModelId: string): boolean {
    return (
      this.canScoringModel(
        SystemPermission.EditScoringModels,
        scoringModelId,
        ScoringModelPermission.EditScoringModel,
      ) ||
      this.canScoringModel(
        SystemPermission.ManageScoringModels,
        scoringModelId,
        ScoringModelPermission.ManageScoringModel,
      )
    );
  }

  canManageScoringModel(scoringModelId: string): boolean {
    return this.canScoringModel(
      SystemPermission.ManageScoringModels,
      scoringModelId,
      ScoringModelPermission.ManageScoringModel,
    );
  }

  canEditTeamScore(teamId: string): boolean {
    return this.canTeam(null, teamId, TeamPermission.EditTeamScore);
  }

  canSubmitTeamScore(teamId: string): boolean {
    return this.canTeam(null, teamId, TeamPermission.SubmitTeamScore);
  }

  canManageTeam(teamId: string): boolean {
    return this.canTeam(null, teamId, TeamPermission.ManageTeam);
  }

  private canEvaluation(
    permission: SystemPermission,
    evaluationId?: string,
    evaluationPermission?: EvaluationPermission,
  ) {
    const permissions = this._permissions;
    const evaluationPermissionClaims = this._evaluationPermissions;
    if (permissions.includes(permission)) {
      return true;
    } else if (evaluationId !== null && evaluationPermission !== null) {
      const evaluationPermissionClaim = evaluationPermissionClaims.find(
        (x) => x.evaluationId === evaluationId,
      );

      if (
        evaluationPermissionClaim &&
        evaluationPermissionClaim.permissions.includes(evaluationPermission)
      ) {
        return true;
      }
    }

    return false;
  }

  private canScoringModel(
    permission: SystemPermission,
    scoringModelId?: string,
    scoringModelPermission?: ScoringModelPermission,
  ) {
    const permissions = this._permissions;
    const scoringModelPermissionClaims = this._scoringModelPermissions;
    if (permissions.includes(permission)) {
      return true;
    } else if (scoringModelId !== null && scoringModelPermission !== null) {
      const scoringModelPermissionClaim = scoringModelPermissionClaims.find(
        (x) => x.scoringModelId === scoringModelId,
      );

      if (
        scoringModelPermissionClaim &&
        scoringModelPermissionClaim.permissions.includes(scoringModelPermission)
      ) {
        return true;
      }
    }

    return false;
  }

  private canTeam(
    permission: SystemPermission,
    teamId?: string,
    teamPermission?: TeamPermission,
  ) {
    const permissions = this._permissions;
    const teamPermissionClaims = this._teamPermissions;
    if (permissions.includes(permission)) {
      return true;
    } else if (teamId !== null && teamPermission !== null) {
      const evaluationPermissionClaim = teamPermissionClaims.find(
        (x) => x.teamId === teamId,
      );

      if (
        evaluationPermissionClaim &&
        evaluationPermissionClaim.permissions.includes(teamPermission)
      ) {
        return true;
      }
    }

    return false;
  }
}
